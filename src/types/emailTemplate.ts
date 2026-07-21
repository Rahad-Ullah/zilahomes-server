import { ReservationStatus } from "../app/modules/reservation/reservation.constants";

export type ICreateAccount = {
  name: string;
  email: string;
  otp: number;
};

export type IResetPassword = {
  email: string;
  otp: number;
};

export interface ILowBalanceWarning {
  adminEmail: string;
  gatewayName: string;
  currentBalance: number;
  requiredBalance: number;
  currency: string;
}

export interface IReservationStatusEmail {
  toEmail: string;
  userName: string;
  reservationId: string;
  propertyName: string;
  checkInDate: string;
  checkOutDate: string;
  totalAmount: number;
  currency: string;
  status: ReservationStatus;
  cancellationReason?: string;
}