import { Model, ObjectId } from 'mongoose';
import { PropertyCategory, PropertyStatus, PropertyStructureType } from './property.constants';

export interface IProperty {
  _id: ObjectId;
  uid: string;
  provider: ObjectId;
  category: PropertyCategory;
  structureType: PropertyStructureType;
  title: string;
  description: string;
  price: number;
  currency: string;
  listing: ObjectId;
  address: {
    street: string;
    city: string;
    state: string;
    postalCode: string;
    country: string;
  };
  location: {
    type: string;
    coordinates: [number, number];
  };
  amenities: string[];
  images: string[];
  videoUrl: string;
  ratingCount: number;
  averageRating: number;
  isFeatured: boolean;
  isVerified: boolean;
  verifiedAt: Date | null;
  status: PropertyStatus;
  isDeleted: boolean;
  createdAt: Date;
  updatedAt: Date;
};

export type PropertyModel = Model<IProperty>;