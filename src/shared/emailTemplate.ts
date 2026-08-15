import { ReservationStatus } from '../app/modules/reservation/reservation.constants';
import config from '../config';
import {
  ICreateAccount,
  ILowBalanceWarning,
  IReservationStatusEmail,
  IResetPassword,
} from '../types/emailTemplate';

const FONT =
  "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";

const banner = `
  <div style="background-color: #F1913D; padding: 24px; text-align: center; border-radius: 10px 10px 0 0;">
    <h1 style="margin: 0; color: #ffffff; font-size: 20px; font-weight: 700; letter-spacing: 0.5px;">
      ${config.server_name}
    </h1>
  </div>
`;

const createAccount = (values: ICreateAccount) => ({
  to: values.email,
  subject: 'Verify your account',
  html: `
    <div style="background-color: #f5f7f9; padding: 30px 15px; font-family: ${FONT}; color: #444;">
      <div style="max-width: 500px; margin: 0 auto; background: #ffffff; border-radius: 10px; overflow: hidden; box-shadow: 0 2px 8px rgba(0,0,0,0.06);">
        ${banner}
        <div style="padding: 30px 24px; text-align: center;">
          <h2 style="margin: 0 0 10px; font-size: 18px; color: #111;">Verify Your Account</h2>
          <p style="margin: 0 0 24px; font-size: 14px; color: #666;">Use the code below to complete your registration.</p>
          
          <div style="display: inline-block; background-color: #fcf8f0; border: 1px dashed #F1913D; border-radius: 8px; padding: 12px 24px; margin-bottom: 24px;">
            <span style="font-family: monospace; font-size: 28px; font-weight: bold; letter-spacing: 4px; color: #F1913D;">
              ${values.otp}
            </span>
          </div>

          <p style="margin: 0 0 32px; font-size: 13px; color: #888888; text-align: center;">
            This code will expire in <strong style="color: #555555;">5 minutes</strong>.
          </p>

          <hr style="border: none; border-top: 1px solid #eef2f5; margin: 32px 0 24px;" />

          <p style="margin: 0; font-size: 12px; color: #999999; text-align: center; line-height: 1.4;">
            If you did not request this verification code, you can safely ignore this email.
          </p>
        </div>
      </div>
    </div>
  `,
});

const resetPassword = (values: IResetPassword) => ({
  to: values.email,
  subject: 'Reset your password',
  html: `
    <div style="background-color: #f5f7f9; padding: 30px 15px; font-family: ${FONT}; color: #444;">
      <div style="max-width: 500px; margin: 0 auto; background: #ffffff; border-radius: 10px; overflow: hidden; box-shadow: 0 2px 8px rgba(0,0,0,0.06);">
        ${banner}
        <div style="padding: 30px 24px; text-align: center;">
          <h2 style="margin: 0 0 10px; font-size: 18px; color: #111;">Reset Password</h2>
          <p style="margin: 0 0 24px; font-size: 14px; color: #666;">Use the code below to reset your password.</p>
          
          <div style="display: inline-block; background-color: #fcf8f0; border: 1px dashed #F1913D; border-radius: 8px; padding: 12px 24px; margin-bottom: 24px;">
            <span style="font-family: monospace; font-size: 28px; font-weight: bold; letter-spacing: 4px; color: #F1913D;">
              ${values.otp}
            </span>
          </div>

          <p style="margin: 0 0 32px; font-size: 13px; color: #888888; text-align: center;">
            This code will expire in <strong style="color: #555555;">5 minutes</strong>.
          </p>

          <hr style="border: none; border-top: 1px solid #eef2f5; margin: 32px 0 24px;" />

          <p style="margin: 0; font-size: 12px; color: #999999; text-align: center; line-height: 1.4;">
            If you did not request this verification code, you can safely ignore this email.
          </p>
        </div>
      </div>
    </div>
  `,
});

const lowBalanceWarning = (values: ILowBalanceWarning) => {
  const missing = Math.max(0, values.requiredBalance - values.currentBalance);

  return {
    to: values.adminEmail,
    subject: `Low Balance Alert - ${values.gatewayName}`,
    html: `
      <div style="background-color: #f5f7f9; padding: 30px 15px; font-family: ${FONT}; color: #444;">
        <div style="max-width: 500px; margin: 0 auto; background: #ffffff; border-radius: 10px; overflow: hidden; box-shadow: 0 2px 8px rgba(0,0,0,0.06);">
          ${banner}
          <div style="padding: 24px;">
            <h2 style="margin: 0 0 12px; font-size: 18px; color: #d32f2f;">Action Required: Low Balance</h2>
            <p style="margin: 0 0 20px; font-size: 14px; color: #666;">
              A payout is on hold because your <strong>${values.gatewayName}</strong> balance is insufficient.
            </p>

            <table style="width: 100%; font-size: 14px; border-collapse: collapse; margin-bottom: 20px;">
              <tr style="border-bottom: 1px solid #eee;">
                <td style="padding: 8px 0; color: #777;">Gateway</td>
                <td style="padding: 8px 0; text-align: right; font-weight: bold;">${values.gatewayName}</td>
              </tr>
              <tr style="border-bottom: 1px solid #eee;">
                <td style="padding: 8px 0; color: #777;">Current Balance</td>
                <td style="padding: 8px 0; text-align: right; color: #d32f2f; font-weight: bold;">${values.currentBalance.toLocaleString()} ${values.currency.toUpperCase()}</td>
              </tr>
              <tr style="border-bottom: 1px solid #eee;">
                <td style="padding: 8px 0; color: #777;">Required Amount</td>
                <td style="padding: 8px 0; text-align: right; font-weight: bold;">${values.requiredBalance.toLocaleString()} ${values.currency.toUpperCase()}</td>
              </tr>
              <tr>
                <td style="padding: 10px 0; font-weight: bold;">Deficit</td>
                <td style="padding: 10px 0; text-align: right; font-weight: bold; color: #d32f2f;">-${missing.toLocaleString()} ${values.currency.toUpperCase()}</td>
              </tr>
            </table>

            <p style="margin: 0; font-size: 12px; color: #999; text-align: center;">Please deposit funds to resume payouts.</p>
          </div>
        </div>
      </div>
    `,
  };
};

const reservationStatusUpdate = (values: IReservationStatusEmail) => ({
  to: values.toEmail,
  subject: `Reservation Update: ${values.propertyName}`,
  html: `
    <div style="background-color: #f5f7f9; padding: 30px 15px; font-family: ${FONT}; color: #444;">
      <div style="max-width: 500px; margin: 0 auto; background: #ffffff; border-radius: 10px; overflow: hidden; box-shadow: 0 2px 8px rgba(0,0,0,0.06);">
        ${banner}
        <div style="padding: 24px;">
          <h2 style="margin: 0 0 8px; font-size: 18px; color: #111;">Reservation Update</h2>
          <p style="margin: 0 0 20px; font-size: 14px; color: #666;">
            Your booking for <strong>${values.propertyName}</strong> is <strong>${values.status}</strong>.
          </p>

          ${
            values.status === ReservationStatus.Cancelled &&
            values.cancellationReason
              ? `
            <p style="margin: 0 0 16px; padding: 10px; background: #fff5f5; border-left: 3px solid #d32f2f; font-size: 13px; color: #c53030;">
              <strong>Reason:</strong> ${values.cancellationReason}
            </p>
          `
              : ''
          }

          <table style="width: 100%; font-size: 14px; border-collapse: collapse; margin-bottom: 20px;">
            <tr style="border-bottom: 1px solid #eee;">
              <td style="padding: 8px 0; color: #777;">Reference</td>
              <td style="padding: 8px 0; text-align: right; font-weight: bold;">#${values.reservationId.slice(-8).toUpperCase()}</td>
            </tr>
            <tr style="border-bottom: 1px solid #eee;">
              <td style="padding: 8px 0; color: #777;">Check-In</td>
              <td style="padding: 8px 0; text-align: right;">${values.checkInDate}</td>
            </tr>
            <tr style="border-bottom: 1px solid #eee;">
              <td style="padding: 8px 0; color: #777;">Check-Out</td>
              <td style="padding: 8px 0; text-align: right;">${values.checkOutDate}</td>
            </tr>
            <tr>
              <td style="padding: 10px 0; font-weight: bold;">Total</td>
              <td style="padding: 10px 0; text-align: right; font-weight: bold; color: #F1913D;">${values.totalAmount.toLocaleString()} ${values.currency.toUpperCase()}</td>
            </tr>
          </table>

          <p style="margin: 0; font-size: 12px; color: #999; text-align: center;">Reply directly to this email if you have questions.</p>
        </div>
      </div>
    </div>
  `,
});

export const emailTemplate = {
  createAccount,
  resetPassword,
  lowBalanceWarning,
  reservationStatusUpdate,
};
