import mongoose from 'mongoose';
import { defineModels } from '../shared/models.js';

export async function connectDb() {
  await mongoose.connect(process.env.MONGO_URL);
  console.log('Connected to MongoDB');
}

export const {
  Account,
  ApiKey,
  Video,
  Blob,
  DocumentationPage,
  DocumentationRevision,
} = defineModels(mongoose);