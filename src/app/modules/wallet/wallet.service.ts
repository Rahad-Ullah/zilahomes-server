import { StatusCodes } from 'http-status-codes';
import ApiError from '../../../errors/ApiError';
import { PayoutProvider, WalletStatus } from './wallet.constants';
import { IWallet } from './wallet.interface';
import { Wallet } from './wallet.model';
import { stripe } from '../../../config/stripe';
import config from '../../../config';

// --------------- connect payout method service ---------------
const connectPayoutMethodService = async (payload: IWallet) => {
  const { user, provider, currency, gatewayBankInfo } = payload;
  let onboardingUrl: string | null = null;

  const existingWallet = await Wallet.findOne({ user });

  // STRIPE CONNECT FLOW
  if (provider === PayoutProvider.STRIPE) {
    let stripeAccountId =
      existingWallet?.gatewayBankInfo?.[PayoutProvider.STRIPE]?.stripeAccountId;

    if (!stripeAccountId) {
      const account = await stripe.accounts.create({
        type: 'express',
        capabilities: { transfers: { requested: true } },
        metadata: { userId: user.toString() },
      });
      stripeAccountId = account.id;
    }

    const accountLink = await stripe.accountLinks.create({
      account: stripeAccountId,
      type: 'account_onboarding',
      refresh_url: `${config.frontend_url}/wallet/onboarding`,
      return_url: `${config.frontend_url}/wallet/success`,
    });

    onboardingUrl = accountLink.url;

    payload.gatewayBankInfo = {
      ...payload.gatewayBankInfo,
      [PayoutProvider.STRIPE]: { stripeAccountId },
    };
  }

  // CHAPA DIRECT TRANSFER SETUP
  if (provider === PayoutProvider.CHAPA) {
    const payloadChapaInfo = gatewayBankInfo?.[PayoutProvider.CHAPA];

    if (!payloadChapaInfo) {
      throw new ApiError(
        StatusCodes.BAD_REQUEST,
        'Chapa bank routing and account information is missing.',
      );
    }
  }

  // LOGICAL DATABASE ATOMIC UPDATE
  const providerBankData = payload.gatewayBankInfo?.[provider];
  const updateQuery: Record<string, any> = {
    provider,
    currency,
    status:
      provider === PayoutProvider.CHAPA
        ? WalletStatus.ACTIVE
        : WalletStatus.PENDING_ONBOARDING,
  };

  if (providerBankData) {
    updateQuery[`gatewayBankInfo.${provider}`] = providerBankData;
  }

  const wallet = await Wallet.findOneAndUpdate(
    { user },
    { $set: updateQuery },
    { new: true, upsert: true },
  );

  return { wallet, onboardingUrl };
};

// --------------- get wallet by user id service ---------------
const getWalletByUserIdService = async (userId: string) => {
  const result = await Wallet.findOne({ user: userId });
  return result;
};

export const WalletServices = {
  connectPayoutMethodService,
  getWalletByUserIdService,
};
