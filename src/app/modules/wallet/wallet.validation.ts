import { z } from 'zod';
import { PayoutProvider, SupportedCurrency } from './wallet.constants';

// =========================================================================
// 1. CONNECT PAYOUT METHOD SCHEMA
// =========================================================================
// Validates the payload when a host sets up or updates their payout destination.
export const connectPayoutMethodValidationSchema = z
  .object({
    body: z.object({
      currency: z.nativeEnum(SupportedCurrency, {
        required_error: 'Currency is required (USD or ETB)',
      }),
      // The client only sends the relevant block inside bankInfo
      bankInfo: z.object({
        [PayoutProvider.CHAPA]: z
          .object({
            accountName: z
              .string({ required_error: 'Legal bank account name is required' })
              .trim()
              .min(1),
            accountNumber: z
              .string({
                required_error:
                  'Bank account or mobile wallet number is required',
              })
              .trim()
              .min(1),
            bankCode: z
              .string({
                required_error: 'Bank routing identifier code is required',
              })
              .trim()
              .min(1),
            bankName: z.string().trim().optional(),
          })
          .optional(),
        [PayoutProvider.STRIPE]: z
          .object({
            stripeAccountId: z
              .string({
                required_error: 'Stripe Connect ID (acct_xxx) is required',
              })
              .trim()
              .min(1),
            bankName: z.string().trim().optional(),
            accountNumberLast4: z.string().trim().max(4).optional(),
          })
          .optional(),
      }),
    }),
  })
  .superRefine((data, ctx) => {
    const { currency, bankInfo } = data.body;

    // Enforce that the matching details object is explicitly sent
    if (currency === SupportedCurrency.USD) {
      if (!bankInfo[PayoutProvider.STRIPE]) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Stripe account information block is missing.',
          path: ['body', 'bankInfo', PayoutProvider.STRIPE],
        });
      }
    }

    if (currency === SupportedCurrency.ETB) {
      if (!bankInfo[PayoutProvider.CHAPA]) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message:
            'Chapa bank routing and account information block is missing.',
          path: ['body', 'bankInfo', PayoutProvider.CHAPA],
        });
      }
    }
  });

// =========================================================================
// 2. PAYOUT WITHDRAWAL REQUEST SCHEMA
// =========================================================================
// Validates the payload when a host requests to cash out their available funds.
export const payoutWithdrawalValidationSchema = z.object({
  body: z.object({
    // Explicitly validate amount as a positive non-zero integer
    amount: z
      .number({ required_error: 'Withdrawal amount is required' })
      .int('Amount must be an integer.')
      .positive('Withdrawal amount must be greater than 0.'),
  }),
});

export const WalletValidations = {
  connectPayoutMethodValidationSchema,
  payoutWithdrawalValidationSchema,
};
