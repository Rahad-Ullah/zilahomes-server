import { model, Schema } from 'mongoose';
import { IWallet, WalletModel } from './wallet.interface';
import { autoIncrementPlugin } from '../../../DB/autoIncrementPlugin';
import {
  PayoutProvider,
  SupportedCurrency,
  WalletStatus,
} from './wallet.constants';

const chapaPayoutDetailsSchema = new Schema(
  {
    accountName: { type: String, required: true, trim: true },
    accountNumber: { type: String, required: true, trim: true },
    bankCode: { type: String, required: true, trim: true },
    bankName: { type: String, trim: true },
  },
  { _id: false },
);

const stripePayoutDetailsSchema = new Schema(
  {
    stripeAccountId: { type: String, required: true, trim: true },
    bankName: { type: String, trim: true },
    accountNumberLast4: { type: String, trim: true },
    fundingType: { type: String, trim: true },
    isOnboardingCompleted: { type: Boolean, default: false },
    payoutsEnabled: { type: Boolean, default: false },
  },
  { _id: false },
);

const walletSchema = new Schema<IWallet, WalletModel>(
  {
    uid: {
      type: String,
      unique: true,
      index: true,
    },
    user: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      unique: true, // Guarantees 1:1 mapping (one wallet per host)
      index: true,
    },
    status: {
      type: String,
      enum: Object.values(WalletStatus),
      default: WalletStatus.PENDING_ONBOARDING,
    },
    provider: {
      type: String,
      enum: Object.values(PayoutProvider),
      default: null,
      validate: {
        validator: function (this: any, value: PayoutProvider) {
          // Rule: USD goes with Stripe, ETB goes with Chapa
          if (this.currency === SupportedCurrency.USD) {
            return value === PayoutProvider.STRIPE;
          }
          if (this.currency === SupportedCurrency.ETB) {
            return value === PayoutProvider.CHAPA;
          }
          return false;
        },
        message:
          'Currency/Provider mismatch! STRIPE requires USD and CHAPA requires ETB.',
      },
    },
    currency: {
      type: String,
      enum: Object.values(SupportedCurrency),
      default: null,
    },
    availableBalance: {
      type: Number,
      required: true,
      default: 0,
    },
    pendingBalance: {
      type: Number,
      required: true,
      default: 0,
    },
    gatewayBankInfo: {
      type: {
        [PayoutProvider.CHAPA]: {
          type: chapaPayoutDetailsSchema,
          required: false,
        },
        [PayoutProvider.STRIPE]: {
          type: stripePayoutDetailsSchema,
          required: false,
        },
      },
      default: null,
    },
  },
  { timestamps: true },
);

// Auto increment uid setup
walletSchema.plugin(autoIncrementPlugin, {
  incField: 'uid',
  prefix: 'WLT',
  counterId: 'wallet_sequence',
  padLength: 6,
});

export const Wallet = model<IWallet, WalletModel>('Wallet', walletSchema);
