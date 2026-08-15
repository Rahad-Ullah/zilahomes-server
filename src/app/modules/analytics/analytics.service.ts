import { User } from '../user/user.model';
import { Property } from '../property/property.model';
import { Reservation } from '../reservation/reservation.model';
import { Transaction } from '../transaction/transaction.model';
import { Types } from 'mongoose';
import { TransactionReferenceType } from '../transaction/transaction.constants';
import { Review } from '../review/review.model';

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

// --------------- get host overview ---------------
const getHostOverview = async (userId: string) => {
  const hostObjectId = new Types.ObjectId(userId);

  // 1. Get all active property IDs owned by this host
  const hostProperties = await Property.find(
    { provider: hostObjectId, isDeleted: false },
    { _id: 1 },
  ).lean();

  const propertyIds = hostProperties.map(p => p._id);

  // If host has no properties, return early with zeroed metrics
  if (propertyIds.length === 0) {
    return {
      totalProperties: 0,
      totalReservations: 0,
      totalReviews: 0,
      averageRating: 0,
      totalRevenue: 0,
    };
  }

  // 2. Fetch overview metrics in parallel
  const [totalProperties, totalReservations, reviewMetrics, revenueResult] =
    await Promise.all([
      // Count properties
      Property.countDocuments({ provider: hostObjectId, isDeleted: false }),

      // Total reservations under the host's properties
      Reservation.countDocuments({
        property: { $in: propertyIds },
        isDeleted: false,
      }),

      // Review metrics: count and average rating for host's properties
      Review.aggregate([
        {
          $match: {
            property: { $in: propertyIds },
            isDeleted: false,
          },
        },
        {
          $group: {
            _id: null,
            totalReviews: { $sum: 1 },
            averageRating: { $avg: '$rating' },
          },
        },
      ]),

      // Revenue: Aggregate transactions linked to this host's reservations
      Transaction.aggregate([
        {
          $match: {
            'reference.type': TransactionReferenceType.Reservation,
            isPaid: true,
          },
        },
        {
          $lookup: {
            from: 'reservations',
            localField: 'reference.id',
            foreignField: '_id',
            as: 'reservation',
          },
        },
        { $unwind: '$reservation' },
        {
          $match: {
            'reservation.property': { $in: propertyIds },
            'reservation.isDeleted': false,
          },
        },
        {
          $group: {
            _id: null,
            totalEarnings: { $sum: '$netAmount' },
          },
        },
      ]),
    ]);

  const reviewData = reviewMetrics[0] || { totalReviews: 0, averageRating: 0 };

  return {
    totalProperties,
    totalReservations,
    totalReviews: reviewData.totalReviews,
    averageRating: Number(reviewData.averageRating.toFixed(2)),
    totalRevenue: revenueResult[0]?.totalEarnings || 0,
  };
};

// --------------- get customer overview ---------------
const getCustomerOverview = async (userId: string) => {
  const customerObjectId = new Types.ObjectId(userId);

  const [totalReservations, transactionMetrics, totalReviews] =
    await Promise.all([
      // Total reservations created by this customer
      Reservation.countDocuments({
        customer: customerObjectId,
        isDeleted: false,
      }),

      // Total transactions and total paid amount by this customer
      Transaction.aggregate([
        {
          $match: {
            user: customerObjectId,
            isPaid: true,
          },
        },
        {
          $group: {
            _id: null,
            totalTransactions: { $sum: 1 },
            totalPaidAmount: { $sum: '$amount' },
          },
        },
      ]),

      // Total reviews submitted by this customer
      Review.countDocuments({
        customer: customerObjectId,
        isDeleted: false,
      }),
    ]);

  const transactionData = transactionMetrics[0] || {
    totalTransactions: 0,
    totalPaidAmount: 0,
  };

  return {
    totalReservations,
    totalTransactions: transactionData.totalTransactions,
    totalPaidAmount: transactionData.totalPaidAmount,
    totalReviews,
  };
};

export const AnalyticsServices = {
  getAdminOverview,
  getHostOverview,
  getCustomerOverview,
};
