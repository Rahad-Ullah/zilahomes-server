import { StatusCodes } from 'http-status-codes';
import ApiError from '../../../errors/ApiError';
import { IProperty } from './property.interface';
import { Property } from './property.model';
import deleteS3File from '../../../shared/deleteS3File';
import { IListing } from '../listing/listing.interface';
import mongoose from 'mongoose';
import { Listing } from '../listing/listing.model';
import QueryBuilder from '../../builder/QueryBuilder';
import { Wishlist } from '../wishlist/wishlist.model';
import { PropertyStatus } from './property.constants';
import { User } from '../user/user.model';
import { UserRole, VerificationStatus } from '../user/user.constant';
import { JwtPayload } from 'jsonwebtoken';

// ------------- create accommodation -------------
const createAccommodation = async (payload: IProperty): Promise<IProperty> => {
  // check host kyc status
  const host = await User.findById(payload.provider).select('verification');
  if (!host) {
    throw new ApiError(StatusCodes.BAD_REQUEST, 'Host not found');
  }
  if (host.verification?.status !== VerificationStatus.Verified) {
    throw new ApiError(
      StatusCodes.UNAUTHORIZED,
      'Please verify your kyc identity first',
    );
  }

  const result = await Property.create(payload);
  return result;
};

// ------------ update accommodation -------------
const updateAccommodation = async (
  id: string,
  payload: IProperty,
): Promise<IProperty | null> => {
  const existingProperty = await Property.findById(id);
  if (!existingProperty) {
    throw new ApiError(StatusCodes.NOT_FOUND, 'Property not found');
  }

  const result = await Property.findByIdAndUpdate(id, payload, { new: true });

  if (result) {
    // unlink old images and video if new images and video are uploaded
    if (
      payload.images &&
      payload.images.length > 0 &&
      existingProperty.images?.length > 0
    ) {
      existingProperty.images.forEach((image: string) => {
        deleteS3File(image);
      });
    }
    if (payload.videoUrl && existingProperty.videoUrl) {
      deleteS3File(existingProperty.videoUrl);
    }
  }

  return result;
};

// ------------- create listing --------------
const createListing = async (payload: IProperty & IListing) => {
  // set property verification and status
  payload.isVerified = true;
  payload.verifiedAt = new Date();
  payload.status = PropertyStatus.Active;

  const session = await mongoose.startSession();
  session.startTransaction();
  try {
    // create property
    const property = await Property.create([payload], { session });
    if (!property) {
      throw new ApiError(StatusCodes.BAD_REQUEST, 'Property creation failed');
    }

    // attach property id to listing
    payload.property = property[0]._id;

    // create listing
    const listing = await Listing.create([payload], { session });
    if (!listing) {
      throw new ApiError(StatusCodes.BAD_REQUEST, 'Listing creation failed');
    }

    // attach listing id to property
    property[0].listing = listing[0]._id;
    await property[0].save({ session });

    await session.commitTransaction();
    return { ...property[0].toObject(), listing: listing[0] };
  } catch (error) {
    await session.abortTransaction();
    throw error;
  } finally {
    session.endSession();
  }
};

// ------------- update listing --------------
const updateListing = async (
  propertyId: string,
  payload: IProperty & IListing,
) => {
  const session = await mongoose.startSession();
  session.startTransaction();
  try {
    // update property
    const property = await Property.findByIdAndUpdate(propertyId, payload, {
      session,
    });
    if (!property) {
      throw new ApiError(StatusCodes.BAD_REQUEST, 'Property not found');
    }

    // update listing
    const listing = await Listing.findByIdAndUpdate(property.listing, payload, {
      session,
    });
    if (!listing) {
      throw new ApiError(StatusCodes.BAD_REQUEST, 'Listing not found');
    }

    // unlink old images and video if new images and video are uploaded
    if (
      payload.images &&
      payload.images.length > 0 &&
      property.images?.length > 0
    ) {
      property.images.forEach((image: string) => {
        deleteS3File(image);
      });
    }
    if (payload.videoUrl && property.videoUrl) {
      deleteS3File(property.videoUrl);
    }

    await session.commitTransaction();
    return { ...property.toObject(), listing };
  } catch (error) {
    await session.abortTransaction();
    throw error;
  } finally {
    session.endSession();
  }
};

// ------------- update status --------------
const updateStatus = async (
  propertyId: string,
  payload: Partial<IProperty>,
  user: JwtPayload,
) => {
  if (payload.status === PropertyStatus.Active) {
    payload.isVerified = true;
    payload.verifiedAt = new Date();
  }

  // check if property is valid
  const existingProperty = await Property.findOne({
    _id: propertyId,
    isDeleted: false,
  })
    .select('provider')
    .lean();
  if (!existingProperty) {
    throw new ApiError(StatusCodes.NOT_FOUND, 'Property not found');
  }

  // check if property is owned by user
  if (user.role === UserRole.Host) {
    if (existingProperty.provider.toString() !== user.id) {
      throw new ApiError(
        StatusCodes.FORBIDDEN,
        'You are not authorized to update this property',
      );
    }
    if (payload.status === PropertyStatus.Active) {
      throw new ApiError(
        StatusCodes.FORBIDDEN,
        'You can not activate this property',
      );
    }
  }

  const result = await Property.findByIdAndUpdate(propertyId, payload, {
    new: true,
  });
  return result;
};

// ------------- delete property by id --------------
const deleteProperty = async (propertyId: string) => {
  const property = await Property.findByIdAndUpdate(
    propertyId,
    { isDeleted: true },
    { new: true },
  );
  if (!property) {
    throw new ApiError(StatusCodes.BAD_REQUEST, 'Property not found');
  }
  return property;
};

// ------------- delete my property by id --------------
const deleteMyProperty = async (propertyId: string, userId: string) => {
  const property = await Property.findById(propertyId);
  if (!property) {
    throw new ApiError(StatusCodes.BAD_REQUEST, 'Property not found');
  }
  if (property.provider.toString() !== userId) {
    throw new ApiError(
      StatusCodes.FORBIDDEN,
      'You are not authorized to delete this property',
    );
  }
  const result = await Property.findByIdAndUpdate(
    propertyId,
    { isDeleted: true },
    { new: true },
  );
  if (!result) {
    throw new ApiError(StatusCodes.BAD_REQUEST, 'Property not found');
  }
  return result;
};

// ------------- get property by id --------------
const getPropertyById = async (
  propertyId: string,
  query: Record<string, unknown>,
) => {
  const property = await Property.findById(propertyId)
    .populate('listing')
    .lean();
  if (!property) {
    throw new ApiError(StatusCodes.BAD_REQUEST, 'Property not found');
  }

  // attach wishlist status
  if (query.userId) {
    const wishlist = await Wishlist.findOne({
      property: propertyId,
      user: query.userId,
    });
    (property as any).isWishlisted = !!wishlist;
  }

  return property;
};

// ------------- get all properties --------------
const getAllProperties = async (query: Record<string, unknown>) => {
  const propertyFilter: Record<string, unknown> = { isDeleted: false };

  // 1. Filter price range
  const minPrice = Number(query.minPrice);
  const maxPrice = Number(query.maxPrice);
  if (!isNaN(minPrice) && !isNaN(maxPrice)) {
    propertyFilter.price = { $gte: minPrice, $lte: maxPrice };
  }

  // 2. Filter by location
  const latitude = Number(query.latitude);
  const longitude = Number(query.longitude);
  if (!isNaN(latitude) && !isNaN(longitude)) {
    propertyFilter.location = {
      $geoWithin: {
        $centerSphere: [
          [longitude, latitude],
          25 / 6378.1, // 25 km converted to radians
        ],
      },
    };
  }

  // 3. Build Sub-Query Filter for Listings (FIXES THE OVERWRITE BUG)
  const listingFilter: Record<string, any> = {};

  if (query['listingPurpose']) {
    listingFilter.purpose = query['listingPurpose'];
  }

  const bedrooms = Number(query.bedrooms);
  if (!isNaN(bedrooms)) {
    listingFilter.bedrooms = bedrooms;
  }

  const bathrooms = Number(query.bathrooms);
  if (!isNaN(bathrooms)) {
    listingFilter.bathrooms = bathrooms;
  }

  const minArea = Number(query.minArea);
  const maxArea = Number(query.maxArea);
  if (!isNaN(minArea) && !isNaN(maxArea)) {
    listingFilter.totalArea = { $gte: minArea, $lte: maxArea };
  }

  // Only query the Listing collection if at least one listing filter was requested
  if (Object.keys(listingFilter).length > 0) {
    const listings = await Listing.find(listingFilter).select('_id').lean();

    const listingIds = listings.map((listing: any) => listing._id);
    propertyFilter.listing = { $in: listingIds };
  }

  // 4. Execute main Property Query
  const propertyQuery = new QueryBuilder(
    Property.find(propertyFilter).populate('listing'),
    query,
  )
    .search([
      'title',
      'address.street',
      'address.city',
      'address.state',
      'address.country',
    ])
    .filter([
      'userId',
      'minPrice',
      'maxPrice',
      'latitude',
      'longitude',
      'bedrooms',
      'bathrooms',
      'minArea',
      'maxArea',
      'listingPurpose',
    ])
    .sort()
    .paginate()
    .fields();

  const [data, pagination] = await Promise.all([
    propertyQuery.modelQuery.lean(),
    propertyQuery.getPaginationInfo(),
  ]);

  // 5. Attach wishlist status if userId is present
  if (query.userId) {
    const wishlist = await Wishlist.find({ user: query.userId }).lean();
    const wishlistMap = new Map(
      wishlist.map((item: any) => [item.property.toString(), item]),
    );

    data.forEach((property: any) => {
      property.isWishlisted = wishlistMap.has(property._id.toString());
    });
  }

  return { data, pagination };
};

// ------------- get top cities with property count --------------
const getTopCities = async () => {
  const result = await Property.aggregate([
    {
      $match: {
        isDeleted: false,
      },
    },
    {
      $group: {
        _id: {
          city: '$address.city',
          country: '$address.country',
        },
        count: { $sum: 1 },
      },
    },
    {
      $sort: {
        count: -1,
      },
    },
    {
      $limit: 12,
    },
    {
      $project: {
        _id: 0,
        city: '$_id.city',
        country: '$_id.country',
        count: 1,
      },
    },
  ]);

  return result;
};

export const PropertyServices = {
  createAccommodation,
  updateAccommodation,
  createListing,
  updateListing,
  updateStatus,
  deleteProperty,
  deleteMyProperty,
  getPropertyById,
  getAllProperties,
  getTopCities,
};
