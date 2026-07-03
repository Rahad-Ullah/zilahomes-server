import { Schema, model } from 'mongoose';
import { IProperty, PropertyModel } from './property.interface';
import {
  PropertyCategory,
  PropertyStatus,
  PropertyStructureType,
} from './property.constants';
import { autoIncrementPlugin } from '../../../DB/autoIncrementPlugin';

const propertySchema = new Schema<IProperty, PropertyModel>(
  {
    uid: {
      type: String,
      unique: true,
      index: true,
    },
    provider: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    category: {
      type: String,
      enum: Object.values(PropertyCategory),
      required: true,
    },
    structureType: {
      type: String,
      enum: Object.values(PropertyStructureType),
      required: true,
    },
    title: {
      type: String,
      required: true,
    },
    description: {
      type: String,
      required: true,
    },
    price: {
      type: Number,
      required: true,
    },
    currency: {
      type: String,
      default: 'USD',
    },
    listing: {
      type: Schema.Types.ObjectId,
      ref: 'Listing',
    },
    address: {
      street: {
        type: String,
        default: '',
      },
      city: {
        type: String,
        default: '',
      },
      state: {
        type: String,
        default: '',
      },
      postalCode: {
        type: String,
        default: '',
      },
      country: {
        type: String,
        default: '',
      },
    },
    location: {
      type: {
        type: String,
        enum: ['Point'],
        default: 'Point',
      },
      coordinates: {
        type: [Number],
        default: [0, 0],
      },
    },
    amenities: {
      type: [String],
      default: [],
    },
    images: {
      type: [String],
      default: [],
    },
    videoUrl: {
      type: String,
      default: '',
    },
    ratingCount: {
      type: Number,
      default: 0,
    },
    averageRating: {
      type: Number,
      default: 0,
    },
    isFeatured: {
      type: Boolean,
      default: false,
    },
    isVerified: {
      type: Boolean,
      default: false,
    },
    verifiedAt: {
      type: Date,
      default: null,
    },
    status: {
      type: String,
      enum: Object.values(PropertyStatus),
      default: PropertyStatus.Draft,
    },
    isDeleted: {
      type: Boolean,
      default: false,
    },
  },
  { timestamps: true },
);

// 2dsphere index for geospatial queries
propertySchema.index({ location: '2dsphere' });

// auto increment uid
propertySchema.plugin(autoIncrementPlugin, {
  incField: 'uid',
  prefix: 'PRP',
  counterId: 'property_sequence',
  padLength: 6
});

export const Property = model<IProperty, PropertyModel>(
  'Property',
  propertySchema,
);
