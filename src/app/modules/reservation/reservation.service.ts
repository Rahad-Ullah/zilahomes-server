import { StatusCodes } from 'http-status-codes';
import ApiError from '../../../errors/ApiError';
import { Property } from '../property/property.model';
import { IReservation } from './reservation.interface';
import { Reservation } from './reservation.model';
import QueryBuilder from '../../builder/QueryBuilder';
import {
  PropertyCategory,
  PropertyStatus,
} from '../property/property.constants';
import { User } from '../user/user.model';
import { TransactionServices } from '../transaction/transaction.service';
import {
  TransactionGateway,
  TransactionReferenceType,
  TransactionStatus,
  TransactionType,
} from '../transaction/transaction.constants';
import { sendNotifications } from '../../../helpers/notificationHelper';
import { NotificationType } from '../notification/notification.constant';
import mongoose, { Types } from 'mongoose';
import { Transaction } from '../transaction/transaction.model';
import { ReservationStatus } from './reservation.constants';
import { Wallet } from '../wallet/wallet.model';
import { IProperty } from '../property/property.interface';
import { CurrencyHelper } from '../../../helpers/currencyHelper';

// -------------- create reservation --------------
const createReservation = async (
  payload: IReservation & { currency: string },
) => {
  // check if the customer is exist
  const customer = await User.findById(payload.customer).select(
    'firstName lastName phone email verification',
  );
  if (!customer) {
    throw new ApiError(StatusCodes.NOT_FOUND, 'Customer not found');
  }

  // check if accommodation is available
  const property = await Property.findOne({
    _id: payload.property,
    isDeleted: false,
  });
  if (!property) {
    throw new ApiError(StatusCodes.NOT_FOUND, 'Property not found');
  }
  if (property.category !== PropertyCategory.Accommodation) {
    throw new ApiError(
      StatusCodes.BAD_REQUEST,
      'Property is not an accommodation',
    );
  }
  if (property.status !== PropertyStatus.Active) {
    throw new ApiError(
      StatusCodes.BAD_REQUEST,
      'Property is not available at the moment',
    );
  }

  // calculate units and price from dates
  const units = Math.ceil(
    (new Date(payload.checkOut).getTime() -
      new Date(payload.checkIn).getTime()) /
      (1000 * 60 * 60 * 24),
  );
  const pricePerUnit = property.price;
  const subtotal = units * pricePerUnit;
  const serviceFee = subtotal * 0;
  const total = subtotal + serviceFee;

  // create reservation
  const reservation = await Reservation.create({
    ...payload,
    pricing: {
      pricePerUnit,
      units,
      subtotal,
      serviceFee,
      total,
    },
  });

  let paymentSession;
  if (payload.currency.toUpperCase() === 'ETB') {
    // handle ethiopian payment
    const exchangeRateETB = await CurrencyHelper.getExchangeRate('ETB');
    const amountETB = total * exchangeRateETB;
    paymentSession = await TransactionServices.createChapaCheckoutSession(
      customer,
      {
        amount: amountETB,
        currency: 'ETB',
        reference: {
          type: TransactionReferenceType.Reservation,
          id: reservation._id.toString(),
        },
      },
    );
  } else {
    // handle international payment
    paymentSession = await TransactionServices.createStripeCheckoutSession(
      customer,
      {
        amount: total,
        currency: 'USD',
        reference: {
          type: TransactionReferenceType.Reservation,
          id: reservation._id.toString(),
        },
      },
    );
  }

  // create transaction
  if (paymentSession.checkoutUrl) {
    await Transaction.create({
      user: customer._id,
      reference: {
        type: TransactionReferenceType.Reservation,
        id: reservation._id,
      },
      type: TransactionType.Payment,
      gateway: paymentSession.gateway,
      gatewayReferenceId: paymentSession.sessionId,
      amount: total,
      netAmount: total,
    });
  }

  // send notification to the host
  sendNotifications({
    type: NotificationType.Reservation,
    receiver: property.provider as unknown as Types.ObjectId,
    title: 'New Reservation',
    message: `You have a new reservation for ${property.title}!`,
    referenceId: property._id.toString(),
  }).catch(error => {
    console.error(
      'Failed to send background notification on reservation:',
      error,
    );
  });

  return paymentSession;
};

// -------------- update reservation --------------
const updateReservation = async (
  id: string,
  payload: IReservation,
  userId: string,
): Promise<IReservation> => {
  // 1. Start the database session and transaction
  const session = await mongoose.startSession();
  session.startTransaction();

  try {
    const existingReservation = await Reservation.findById(id).session(session);
    if (!existingReservation) {
      throw new ApiError(StatusCodes.NOT_FOUND, 'Reservation not found');
    }
    if (payload.status === existingReservation.status) {
      throw new ApiError(
        StatusCodes.BAD_REQUEST,
        `Reservation is already ${existingReservation.status}`,
      );
    }

    const updatedReservation = await Reservation.findByIdAndUpdate(
      id,
      payload,
      { new: true, session },
    ).populate('property');
    const property = updatedReservation?.property as unknown as IProperty;

    if (!updatedReservation) {
      throw new ApiError(
        StatusCodes.INTERNAL_SERVER_ERROR,
        'Failed to update reservation',
      );
    }

    // Update wallet balance after completion
    if (
      payload.status === ReservationStatus.Completed &&
      existingReservation.status !== ReservationStatus.Completed
    ) {
      const transaction = await Transaction.findOne({
        reference: {
          type: TransactionReferenceType.Reservation,
          id: id,
        },
        type: TransactionType.Payment,
        isPaid: true,
      }).session(session);

      if (!transaction) {
        throw new ApiError(
          StatusCodes.NOT_FOUND,
          'Paid transaction not found for this reservation',
        );
      }

      const wallet = await Wallet.findOneAndUpdate(
        { user: (updatedReservation.property as any).provider },
        {
          $inc: {
            availableBalance: transaction.netAmount,
            pendingBalance: -transaction.netAmount,
          },
        },
        { new: true, session },
      );

      if (!wallet) {
        throw new ApiError(StatusCodes.NOT_FOUND, 'Wallet not found');
      }
    }

    // refund if reservation is cancelled
    if (
      payload.status === ReservationStatus.Cancelled &&
      existingReservation.status !== ReservationStatus.Cancelled
    ) {
      const transaction = await Transaction.findOne({
        reference: {
          type: TransactionReferenceType.Reservation,
          id: id,
        },
        type: TransactionType.Payment,
      }).session(session);

      if (transaction?.isPaid) {
        const calculatedRefundAmountUSD =
          transaction.status === TransactionStatus.Pending
            ? transaction.amount
            : transaction.netAmount;

        const exchangeRate = await CurrencyHelper.getExchangeRate('ETB');
        const calculatedRefundAmountETB =
          calculatedRefundAmountUSD * exchangeRate;

        // initiate refund to chapa/stripe
        if (transaction.gateway === TransactionGateway.Stripe) {
          await TransactionServices.refundStripePayment({
            paymentIntentId: transaction.gatewayReferenceId,
            amount: calculatedRefundAmountUSD,
            reason: 'requested_by_customer',
            metadata: {
              userId: property.provider.toString(),
              referenceType: TransactionReferenceType.Reservation,
              referenceId: id,
              transactionId: transaction._id.toString(),
            },
          });
        } else if (transaction.gateway === TransactionGateway.Chapa) {
          await TransactionServices.refundChapaPayment({
            txRef: transaction.gatewayReferenceId,
            amount: calculatedRefundAmountETB,
            reason: 'requested_by_customer',
            meta: {
              userId: property.provider.toString(),
              referenceType: TransactionReferenceType.Reservation,
              referenceId: id,
              transactionId: transaction._id.toString(),
            },
          });
        }

        const refundTransaction = await Transaction.create({
          user: userId,
          reference: {
            type: TransactionReferenceType.Reservation,
            id: id,
          },
          type: TransactionType.Refund,
          gateway: transaction.gateway,
          gatewayReferenceId: transaction.gatewayReferenceId,
          amount: calculatedRefundAmountUSD,
          netAmount: calculatedRefundAmountUSD,
        });

        if (!refundTransaction) {
          throw new ApiError(
            StatusCodes.INTERNAL_SERVER_ERROR,
            'Failed to create refund transaction',
          );
        }
      }
    }

    // send notification email to the host and customer
    [existingReservation.customer, property.provider].forEach(user => {
      sendNotifications({
        type: NotificationType.Reservation,
        receiver: user as unknown as Types.ObjectId,
        title: `Reservation ${payload.status}`,
        message: `Your reservation for ${property.title} has been ${payload.status}`,
        referenceId: id,
      }).catch(error => {
        console.error(
          'Failed to send background notification on reservation:',
          error,
        );
      });
    });

    // 2. Commit the transaction if everything passes successfully
    await session.commitTransaction();
    return updatedReservation;
  } catch (error) {
    // 3. Roll back any database updates made during this block if an error hits
    await session.abortTransaction();
    throw error;
  } finally {
    // 4. Always close the session to free up the DB connection pool
    await session.endSession();
  }
};

// -------------- delete reservation --------------
const deleteReservation = async (id: string): Promise<IReservation> => {
  const result = await Reservation.findByIdAndUpdate(
    id,
    { isDeleted: true },
    { new: true },
  );
  if (!result) {
    throw new ApiError(StatusCodes.NOT_FOUND, 'Reservation not found');
  }
  return result;
};

// -------------- get reservation by id --------------
const getReservationById = async (id: string): Promise<IReservation> => {
  const result = await Reservation.findById(id)
    .populate('property')
    .populate('customer');
  if (!result) {
    throw new ApiError(StatusCodes.NOT_FOUND, 'Reservation not found');
  }
  return result;
};

// -------------- get all reservations --------------
const getAllReservations = async (query: Record<string, unknown>) => {
  // pre-filter
  const filter: any = { isDeleted: false };
  if (query.searchTerm) {
    const customers = await User.find({
      $or: [
        { firstName: { $regex: query.searchTerm, $options: 'i' } },
        { lastName: { $regex: query.searchTerm, $options: 'i' } },
        { email: { $regex: query.searchTerm, $options: 'i' } },
        { phone: { $regex: query.searchTerm, $options: 'i' } },
      ],
    });
    filter.customer = { $in: customers.map(customer => customer._id) };
  }

  if (query.provider) {
    const properties = await Property.find({
      provider: query.provider,
    }).select('_id');
    filter.property = { $in: properties.map(property => property._id) };
  }

  const reservationQuery = new QueryBuilder(Reservation.find(filter), query)
    .filter(['provider'])
    .sort()
    .paginate()
    .fields();

  const [data, pagination] = await Promise.all([
    reservationQuery.modelQuery
      .populate('property')
      .populate('customer')
      .populate('transaction'),
    reservationQuery.getPaginationInfo(),
  ]);

  return { data, pagination };
};

export const ReservationServices = {
  createReservation,
  updateReservation,
  deleteReservation,
  getReservationById,
  getAllReservations,
};
