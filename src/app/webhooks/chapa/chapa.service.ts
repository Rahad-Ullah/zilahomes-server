import { Transaction } from '../../modules/transaction/transaction.model';
import {
  TransactionGateway,
  TransactionReferenceType,
  TransactionStatus,
  TransactionType,
} from '../../modules/transaction/transaction.constants';
import { Reservation } from '../../modules/reservation/reservation.model';
import { Setting } from '../../modules/setting/setting.model';
import { CurrencyHelper } from '../../../helpers/currencyHelper';
import { SupportedCurrency } from '../../modules/wallet/wallet.constants';
import { Wallet } from '../../modules/wallet/wallet.model';

// ----------------- on checkout session completed -----------------
const onChargeSuccess = async (payload: any) => {
  const {
    amount,
    charge,
    currency,
    reference,
    tx_ref,
    payment_method,
    status,
    meta,
    created_at,
  } = payload;

  // 1. Extract custom metadata safely
  // Chapa returns meta as an object or sometimes stringified based on setup, let's guard it
  let parsedMeta = meta;
  if (typeof meta === 'string') {
    try {
      parsedMeta = JSON.parse(meta);
    } catch {
      parsedMeta = null;
    }
  }

  const { userId, referenceType, referenceId } = parsedMeta || {};

  if (!userId || !referenceType || !referenceId) {
    console.error(
      `[Chapa Webhook Error] Missing crucial metadata for transaction reference: ${tx_ref}`,
    );
    return;
  }

  // 2. Fetch platform pricing parameters
  const setting = await Setting.findOne().select('platformFeePercentage');

  // 3. Format financial data
  // Chapa amounts are already parsed as clean decimal floats (e.g., "140.80"), NOT cents!
  const totalAmount = parseFloat(amount);
  const gatewayFee = parseFloat(charge) || 0; // Chapa's processor fee is returned explicitly inside 'charge'
  const platformFeePercentage = setting?.platformFeePercentage || 0;
  const platformFee = (totalAmount * platformFeePercentage) / 100;
  const netAmount = totalAmount - platformFee;

  const isPaid = status === 'success';

  try {
    // 4. Update the formal Transaction document inside your MongoDB ledger
    const transaction = await Transaction.findOneAndUpdate(
      {
        gateway: TransactionGateway.Chapa,
        gatewayReferenceId: tx_ref, // Track via your generated transaction string
      },
      {
        user: userId,
        reference: {
          type: referenceType as TransactionReferenceType,
          id: referenceId,
        },
        type: TransactionType.Payment,
        paymentMethod: payment_method || 'chapa_digital',
        amount: totalAmount,
        gatewayFee: gatewayFee,
        platformFeePercentage: platformFeePercentage,
        platformFee: platformFee,
        netAmount: netAmount,
        currency: currency?.toUpperCase() || 'USD',
        status: isPaid ? TransactionStatus.Completed : TransactionStatus.Failed,
        isPaid: isPaid,
        paidAt: isPaid ? new Date(created_at) : undefined,
      },
      { upsert: true, new: true },
    );

    console.log(
      `[Chapa Webhook Success] Transaction logged successfully into Ledger: ${transaction._id}`,
    );

    // 5. Trigger Fulfillment Logic matching your Stripe pattern
    switch (referenceType) {
      case TransactionReferenceType.Reservation:
        await Reservation.findByIdAndUpdate(referenceId, {
          $set: {
            transaction: transaction._id,
            'pricing.isPaid': isPaid,
          },
        });
        await Wallet.findOneAndUpdate(
          { user: userId },
          {
            $inc: {
              pendingBalance: netAmount,
            },
          },
        );
        break;

      // Add other ZilaHomes business reference paths here...
      default:
        break;
    }
  } catch (error: any) {
    console.error(
      `[Database Error] Failed to log Chapa ledger transaction for reference ${tx_ref}:`,
      error.message,
    );
    throw error;
  }
};

// ----------------- on async payment failed -----------------
const onChargeFailed = async (payload: any) => {
  const {
    amount,
    charge,
    currency,
    reference,
    tx_ref,
    payment_method,
    status,
    meta,
  } = payload;

  // 1. Extract custom metadata safely
  let parsedMeta = meta;
  if (typeof meta === 'string') {
    try {
      parsedMeta = JSON.parse(meta);
    } catch {
      parsedMeta = null;
    }
  }

  const { userId, referenceType, referenceId } = parsedMeta || {};

  if (!userId || !referenceType || !referenceId) {
    console.error(
      `[Chapa Webhook Error] Missing crucial metadata for failed transaction reference: ${tx_ref}`,
    );
    return;
  }

  // 2. Fetch platform pricing parameters
  const setting = await Setting.findOne().select('platformFeePercentage');

  // 3. Format financial data
  const totalAmount = parseFloat(amount) || 0;
  const gatewayFee = parseFloat(charge) || 0;
  const platformFeePercentage = setting?.platformFeePercentage || 0;
  const platformFee = (totalAmount * platformFeePercentage) / 100;
  const netAmount = totalAmount - platformFee;

  // Determine clean transaction status mapping based on Chapa's response status string
  const finalStatus =
    status === 'cancelled'
      ? TransactionStatus.Cancelled
      : TransactionStatus.Failed;

  try {
    // 4. Update or create the transaction document inside your MongoDB ledger to mark it as Failed/Cancelled
    const transaction = await Transaction.findOneAndUpdate(
      {
        gateway: TransactionGateway.Chapa,
        gatewayReferenceId: tx_ref,
      },
      {
        $set: {
          user: userId,
          reference: {
            type: referenceType as TransactionReferenceType,
            id: referenceId,
          },
          type: TransactionType.Payment,
          paymentMethod: payment_method || 'chapa_digital',
          amount: totalAmount,
          gatewayFee: gatewayFee,
          platformFeePercentage: platformFeePercentage,
          platformFee: platformFee,
          netAmount: netAmount,
          currency: currency?.toUpperCase() || 'USD',
          status: finalStatus,
          isPaid: false,
        },
      },
      { upsert: true, new: true },
    );

    console.log(
      `[Chapa Webhook Failure] Transaction ${transaction._id} logged into Ledger as ${finalStatus}.`,
    );

    // 5. Reverse Fulfillment Logic (Release the held hotel room/resource)
    switch (referenceType) {
      case TransactionReferenceType.Reservation:
        await Reservation.findByIdAndUpdate(referenceId, {
          $set: {
            transaction: transaction._id,
            'pricing.isPaid': false, // Ensure reservation remains unfulfilled / unpaid
          },
        });
        break;

      default:
        break;
    }
  } catch (error: any) {
    console.error(
      `[Database Error] Failed to process Chapa payment failure/cancellation for reference ${tx_ref}:`,
      error.message,
    );
    throw error;
  }
};

// ---------------- on refund updated ----------------
const onRefundUpdated = async (payload: any) => {
  const { tx_ref, status, payment_method, created_at, meta } = payload;

  const { userId, referenceType, transactionId } = meta || {};

  if (!tx_ref || !userId || !referenceType || !transactionId) {
    console.error(
      `[Chapa Webhook Error] Missing crucial metadata in refund payload:`,
      payload,
    );
    return;
  }

  // 1. Determine if the refund succeeded or failed/reversed
  const isSuccess = status === 'refunded';
  const isFailed = status === 'reversed' || status === 'failed';

  try {
    // 2. Find transaction via DB using tx_ref (or payload.meta.transactionId if available)
    const transaction = await Transaction.findById(transactionId);

    if (!transaction) {
      console.error(
        `[Chapa Webhook Error] Original transaction not found for tx_ref: ${tx_ref}`,
      );
      return;
    }

    // -------------------------------------------------------------
    // CASE A: REFUND SUCCESS
    // -------------------------------------------------------------
    if (isSuccess) {
      await Transaction.findByIdAndUpdate(transaction._id, {
        $set: {
          paymentMethod: payment_method || transaction.paymentMethod,
          status: TransactionStatus.Completed,
          isPaid: true,
          paidAt: new Date(created_at || Date.now()),
        },
      });

      // Deduction/Fulfillment reversal logic
      switch (referenceType) {
        case TransactionReferenceType.Reservation:
          await Wallet.findOneAndUpdate(
            { user: userId },
            {
              $inc: {
                pendingBalance: -transaction.amount,
              },
            },
          );
      }

      console.log(
        `[Chapa Webhook Success] Transaction ${transaction._id} marked as REFUNDED. Total refunded: $${transaction.amount} USD`,
      );
      return;
    }

    // -------------------------------------------------------------
    // CASE B: REFUND FAILED / REVERSED
    // -------------------------------------------------------------
    if (isFailed) {
      await Transaction.findByIdAndUpdate(transaction._id, {
        $set: {
          status: TransactionStatus.Failed,
          isPaid: false,
        },
      });

      console.error(
        `[Chapa Webhook Alert] Refund FAILED/REVERSED for transaction ${transaction._id} (tx_ref: ${tx_ref}). Status: ${status}`,
      );

      // Optional: Send alert to admin queue for manual processing/bank wire
      return;
    }

    console.warn(
      `[Chapa Webhook Warning] Unrecognized refund status "${status}" for tx_ref: ${tx_ref}`,
    );
  } catch (error: any) {
    console.error(
      `[Database Error] Failed to process Chapa refund webhook for tx_ref ${tx_ref}:`,
      error.message,
    );
    throw error;
  }
};

// ---------------- on payout success ----------------
const onPayoutSuccess = async (payload: any) => {
  const { amount, charge, reference, status, created_at } = payload;

  // 1. Deconstruct the custom reference pattern safely
  // Since Chapa Payouts do not traditionally pass a 'meta' object back in webhooks,
  // we extract userId and referenceId directly out of the generated reference string.
  const referenceParts = reference?.split('-') || [];
  const [prefix, walletId] = referenceParts;

  if (prefix !== 'ZILA_PAYOUT' || !walletId) {
    console.error(
      `[Chapa Webhook Error] Invalid or malformed payout reference format: ${reference}`,
    );
    return;
  }

  // 2. Format financial data
  const exchangeRate = await CurrencyHelper.getExchangeRate('ETB');
  const totalAmountETB = parseFloat(amount);
  const totalAmountUSD = totalAmountETB / exchangeRate;
  const gatewayFeeETB = parseFloat(charge) || 0;
  const gatewayFeeUSD = gatewayFeeETB / exchangeRate;

  // For a payout, the Net Amount sent to the host's wallet is the requested amount.
  // The gateway fee is absorbed by the platform's main operational Chapa balance.
  const netAmount = totalAmountUSD;
  const isPaid = status === 'success';

  try {
    // 3. Log or update the Payout Transaction document inside your MongoDB ledger
    const transaction = await Transaction.findOneAndUpdate(
      {
        type: TransactionType.Payout,
        gateway: TransactionGateway.Chapa,
        gatewayReferenceId: reference, // Using the unique ZILA reference string as trackable key
      },
      {
        paymentMethod: 'chapa_transfer',
        gatewayFee: gatewayFeeUSD,
        platformFeePercentage: 0, // Fee calculation already completed during the initial payment charge
        platformFee: 0,
        netAmount: netAmount,
        currency: SupportedCurrency.USD,
        status: isPaid ? TransactionStatus.Completed : TransactionStatus.Failed,
        isPaid: isPaid,
        paidAt: isPaid ? new Date(created_at || Date.now()) : undefined,
      },
      { upsert: true, new: true },
    );

    console.log(
      `[Chapa Webhook Success] Payout logged successfully into Ledger: ${transaction._id}`,
    );

    // 4. Trigger Payout Fulfillment Logic
    if (isPaid) {
      await Wallet.findByIdAndUpdate(walletId, {
        $inc: {
          availableBalance: -netAmount,
        },
      });

      console.log(
        `[Fulfillment Success] Wallet ${walletId} funded successfully.`,
      );
    }
  } catch (error: any) {
    console.error(
      `[Database Error] Failed to log Chapa ledger payout transaction for reference ${reference}:`,
      error.message,
    );
    throw error;
  }
};

// ---------------- on payout failed ----------------
const onPayoutFailed = async (payload: any) => {
  const { amount, charge, reference, status, created_at } = payload;

  // 1. Deconstruct the custom reference pattern safely
  const referenceParts = reference?.split('-') || [];
  const [prefix, walletId] = referenceParts;

  if (prefix !== 'ZILA_PAYOUT' || !walletId) {
    console.error(
      `[Chapa Webhook Error] Invalid or malformed payout reference format: ${reference}`,
    );
    return;
  }

  // 2. Format financial data (Convert Chapa's ETB response to your platform's USD base)
  const exchangeRate = await CurrencyHelper.getExchangeRate('ETB');
  const totalAmountETB = parseFloat(amount);
  const totalAmountUSD = totalAmountETB / exchangeRate;
  const gatewayFeeETB = parseFloat(charge) || 0;
  const gatewayFeeUSD = gatewayFeeETB / exchangeRate;

  const netAmount = totalAmountUSD;

  try {
    // 3. Log or update the Failed Payout Transaction document inside your MongoDB ledger
    const transaction = await Transaction.findOneAndUpdate(
      {
        type: TransactionType.Payout,
        gateway: TransactionGateway.Chapa,
        gatewayReferenceId: reference,
      },
      {
        paymentMethod: 'chapa_transfer',
        gatewayFee: gatewayFeeUSD,
        platformFeePercentage: 0,
        platformFee: 0,
        netAmount: netAmount,
        currency: SupportedCurrency.USD,
        status: TransactionStatus.Failed, // Explicitly set to Failed
        isPaid: false,
        paidAt: undefined,
      },
      { upsert: true, new: true },
    );

    console.log(
      `[Chapa Webhook Failure Logged] Payout failure recorded in Ledger: ${transaction._id}`,
    );

    // 4. Trigger Payout Failure Recovery Logic
    // NOTE: If you deduct the money from the wallet *before* sending to Chapa (Escrow model),
    // you must uncomment the block below to refund their money back into their balance!
    /*
    await Wallet.findByIdAndUpdate(walletId, {
      $inc: {
        availableBalance: netAmount, // Refund the failed payout amount back to the host
      },
    });
    console.log(`[Reversal Success] Wallet ${walletId} balance restored due to payout failure.`);
    */
  } catch (error: any) {
    console.error(
      `[Database Error] Failed to log Chapa ledger payout failure for reference ${reference}:`,
      error.message,
    );
    throw error;
  }
};

export const ChapaWebhookServices = {
  onChargeSuccess,
  onChargeFailed,
  onRefundUpdated,
  onPayoutSuccess,
  onPayoutFailed,
};
