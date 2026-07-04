import express from 'express';
import { PropertyController } from './property.controller';
import { PropertyValidations } from './property.validation';
import auth from '../../middlewares/auth';
import { UserRole } from '../user/user.constant';
import validateRequest from '../../middlewares/validateRequest';
import fileUploadHandler from '../../middlewares/fileUploadHandler';

const router = express.Router();

// create accommodation
router.post(
    '/accommodation/create',
    auth(UserRole.Host),
    fileUploadHandler(),
    validateRequest(PropertyValidations.createAccommodationSchema),
    PropertyController.createAccommodation,
);

// update accommodation
router.patch(
    '/accommodation/:id',
    auth(UserRole.Host, UserRole.Admin, UserRole.SuperAdmin),
    fileUploadHandler(),
    validateRequest(PropertyValidations.updateAccommodationSchema),
    PropertyController.updateAccommodation,
);

// create listing
router.post(
    '/listing/create',
    auth(UserRole.Admin, UserRole.SuperAdmin),
    fileUploadHandler(),
    validateRequest(PropertyValidations.createListingSchema),
    PropertyController.createListing,
);

// update listing
router.patch(
    '/listing/:id',
    auth(UserRole.Admin, UserRole.SuperAdmin),
    fileUploadHandler(),
    validateRequest(PropertyValidations.updateListingSchema),
    PropertyController.updateListing,
);

// update status
router.patch(
  '/:id',
  auth(UserRole.Host, UserRole.Admin, UserRole.SuperAdmin),
  validateRequest(PropertyValidations.updateStatusSchema),
  PropertyController.updateStatus,
);

// delete property
router.delete(
    '/:id',
    auth(UserRole.Admin, UserRole.SuperAdmin),
    validateRequest(PropertyValidations.deletePropertySchema),
    PropertyController.deleteProperty,
);

// delete my property
router.delete(
    '/my-property/:id',
    auth(UserRole.Host, UserRole.Admin, UserRole.SuperAdmin),
    validateRequest(PropertyValidations.deletePropertySchema),
    PropertyController.deleteMyProperty,
);

// get top cities
router.get(
    '/top-cities',
    PropertyController.getTopCities,
);

// get property by id
router.get(
    '/:id',
    validateRequest(PropertyValidations.getPropertyByIdSchema),
    PropertyController.getPropertyById,
);

// get all properties
router.get(
    '/',
    PropertyController.getAllProperties,
);

export const PropertyRoutes = router;