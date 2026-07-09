import express from 'express';
import { WalletController } from './wallet.controller';
import auth from '../../middlewares/auth';
import { UserRole } from '../user/user.constant';
import validateRequest from '../../middlewares/validateRequest';
import { WalletValidations } from './wallet.validation';

const router = express.Router();

// connect payout method
router.post(
  '/payout-method/connect',
  auth(UserRole.Host),
  validateRequest(WalletValidations.connectPayoutMethod),
  WalletController.connectPayoutMethod,
);

export const walletRoutes = router;
