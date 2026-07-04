import { Request, Response } from 'express';
import { PropertyServices } from './property.service';
import catchAsync from '../../../shared/catchAsync';
import sendResponse from '../../../shared/sendResponse';
import { StatusCodes } from 'http-status-codes';
import { PropertyCategory } from './property.constants';
import { getMultipleFilesPath, getSingleFilePath } from '../../../shared/getFilePath';
import ApiError from '../../../errors/ApiError';

// create accommodation
const createAccommodation = catchAsync(async (req: Request, res: Response) => {
  const images = getMultipleFilesPath(req.files, 'image');
  const videoUrl = getSingleFilePath(req.files, 'media');
  // check if images and videoUrl is empty
  if (!Array.isArray(images) || images.length === 0) {
    throw new ApiError(StatusCodes.BAD_REQUEST, 'Minimum 1 image is required');
  }

  const payload = {
    provider: req.user.id,
    category: PropertyCategory.Accommodation,
    images,
    videoUrl,
    ...req.body,
  };

  const result = await PropertyServices.createAccommodation(payload);

  sendResponse(res, {
    statusCode: StatusCodes.CREATED,
    success: true,
    message: 'Accommodation created successfully',
    data: result,
  });
});

// update accommodation
const updateAccommodation = catchAsync(async (req: Request, res: Response) => {
  const { id } = req.params;
  const images = getMultipleFilesPath(req.files, 'image');
  const videoUrl = getSingleFilePath(req.files, 'media');
  const payload = {
    images,
    videoUrl,
    ...req.body,
  };

  const result = await PropertyServices.updateAccommodation(id as string, payload);

  sendResponse(res, {
    statusCode: StatusCodes.OK,
    success: true,
    message: 'Accommodation updated successfully',
    data: result,
  });
});

// create listing
const createListing = catchAsync(async (req: Request, res: Response) => {
  const images = getMultipleFilesPath(req.files, 'image');
  const videoUrl = getSingleFilePath(req.files, 'media');
  // check if images and videoUrl is empty
  if (!Array.isArray(images) || images.length === 0) {
    throw new ApiError(StatusCodes.BAD_REQUEST, 'Minimum 1 image is required');
  }

  const payload = {
    provider: req.user.id,
    category: PropertyCategory.Listing,
    images,
    videoUrl,
    ...req.body,
  };

  const result = await PropertyServices.createListing(payload);

  sendResponse(res, {
    statusCode: StatusCodes.CREATED,
    success: true,
    message: 'Listing created successfully',
    data: result,
  });
});

// update listing
const updateListing = catchAsync(async (req: Request, res: Response) => {
  const { id } = req.params;
  const images = getMultipleFilesPath(req.files, 'image');
  const videoUrl = getSingleFilePath(req.files, 'media');
  const payload = {
    images,
    videoUrl,
    ...req.body,
  };

  const result = await PropertyServices.updateListing(id as string, payload);

  sendResponse(res, {
    statusCode: StatusCodes.OK,
    success: true,
    message: 'Listing updated successfully',
    data: result,
  });
});

// update status
const updateStatus = catchAsync(async (req: Request, res: Response) => {
  const result = await PropertyServices.updateStatus(req.params.id as string, req.body, req.user);

  sendResponse(res, {
    statusCode: StatusCodes.OK,
    success: true,
    message: 'Property status updated successfully',
    data: result,
  });
});

// delete property by id
const deleteProperty = catchAsync(async (req: Request, res: Response) => {
  const { id } = req.params;
  const result = await PropertyServices.deleteProperty(id as string);

  sendResponse(res, {
    statusCode: StatusCodes.OK,
    success: true,
    message: 'Property deleted successfully',
    data: result,
  });
});

// delete my property by id
const deleteMyProperty = catchAsync(async (req: Request, res: Response) => {
  const { id } = req.params;
  const result = await PropertyServices.deleteMyProperty(id as string, req.user.id as string);

  sendResponse(res, {
    statusCode: StatusCodes.OK,
    success: true,
    message: 'Property deleted successfully',
    data: result,
  });
});

// get property by id
const getPropertyById = catchAsync(async (req: Request, res: Response) => {
  const { id } = req.params;
  const result = await PropertyServices.getPropertyById(id as string, req.query);

  sendResponse(res, {
    statusCode: StatusCodes.OK,
    success: true,
    message: 'Property fetched successfully',
    data: result,
  });
});

// get all properties
const getAllProperties = catchAsync(async (req: Request, res: Response) => {
  const result = await PropertyServices.getAllProperties(req.query);

  sendResponse(res, {
    statusCode: StatusCodes.OK,
    success: true,
    message: 'Properties fetched successfully',
    data: result.data,
    pagination: result.pagination,
  });
});

// get top cities
const getTopCities = catchAsync(async (req: Request, res: Response) => {
  const result = await PropertyServices.getTopCities();

  sendResponse(res, {
    statusCode: StatusCodes.OK,
    success: true,
    message: 'Top cities fetched successfully',
    data: result,
  });
});

export const PropertyController = {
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