import { User } from '../user/user.model';
import { Property } from '../property/property.model';
import { Reservation } from '../reservation/reservation.model';
import { Transaction } from '../transaction/transaction.model';

// -------------- get admin overview --------------
const getAdminOverview = async (query: Record<string, unknown>) => {
  const year = Number(query?.year) || new Date().getFullYear();

  const [
    totalUsers,
    userDistribution,
    totalProperties,
    totalReservations,
    totalReservationResult,
    dbRevenueGrowth,
    totalRevenueResult,
  ] = await Promise.all([
    User.countDocuments({ role: { $ne: 'super_admin' }, isDeleted: false }),
    User.aggregate([
      {
        $match: {
          role: { $ne: 'super_admin' },
          isDeleted: false,
        },
      },
      {
        $group: {
          _id: '$role',
          count: { $sum: 1 },
        },
      },
    ]),
    Property.countDocuments({ isDeleted: false }),
    Reservation.countDocuments({ isDeleted: false }),
    Reservation.aggregate([
      { $match: { status: 'completed' } },
      {
        $group: {
          _id: null,
          totalReservationAmount: { $sum: '$pricing.total' },
        },
      },
    ]),
    Reservation.aggregate([
      {
        $match: {
          status: 'completed',
          createdAt: {
            $gte: new Date(year, 0, 1),
            $lt: new Date(year + 1, 0, 1),
          },
        },
      },
      {
        $group: {
          _id: { $month: '$createdAt' },
          revenue: { $sum: '$pricing.total' },
        },
      },
    ]),
    // Aggregate platform fees, gateway fees, and calculate net revenue directly
    Transaction.aggregate([
      {
        $match: { isPaid: true },
      },
      {
        $group: {
          _id: null,
          totalPlatformFees: { $sum: '$platformFee' },
          totalGatewayFees: { $sum: '$gatewayFee' }, // adjust field name if it differs (e.g., '$gatewayCharge')
        },
      },
      {
        $project: {
          _id: 0,
          totalPlatformFees: 1,
          totalGatewayFees: 1,
          totalNetRevenue: {
            $subtract: ['$totalPlatformFees', '$totalGatewayFees'],
          },
        },
      },
    ]),
  ]);

  const monthNames = [
    'Jan',
    'Feb',
    'Mar',
    'Apr',
    'May',
    'Jun',
    'Jul',
    'Aug',
    'Sep',
    'Oct',
    'Nov',
    'Dec',
  ];

  // create a map of the DB results for quick lookup [month_number: revenue]
  const revenueMap = new Map<number, number>(
    dbRevenueGrowth.map(item => [item._id, item.revenue]),
  );

  // generate the definitive 12-month array
  const revenueGrowth = monthNames.map((month, index) => {
    const monthNumber = index + 1;
    return {
      month,
      revenue: revenueMap.get(monthNumber) || 0,
    };
  });

  return {
    totalUsers,
    userDistribution,
    totalProperties,
    totalReservations,
    totalReservationAmount:
      totalReservationResult[0]?.totalReservationAmount || 0,
    totalPlatformFees: totalRevenueResult[0]?.totalPlatformFees || 0,
    totalGatewayFees: totalRevenueResult[0]?.totalGatewayFees || 0,
    totalRevenue: totalRevenueResult[0]?.totalNetRevenue || 0,
    revenueGrowth,
  };
};

export const AnalyticsServices = {
  getAdminOverview,
};
