import express from 'express';
import { AnalyticsController } from './analytics.controller';
import auth from '../../middlewares/auth';
import { UserRole } from '../user/user.constant';

const router = express.Router();

// get admin overview
router.get('/overview/admin', AnalyticsController.getAdminOverview);

// get host overview
router.get(
  '/overview/host',
  auth(UserRole.Host),
  AnalyticsController.getHostOverview,
);

// get customer overview
router.get(
  '/overview/customer',
  auth(UserRole.Customer),
  AnalyticsController.getCustomerOverview,
);

export const analyticsRoutes = router;
