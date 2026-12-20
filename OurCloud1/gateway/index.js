import express from 'express';
import { connectDb } from './db.js';
import { connectRedis } from './cluster.js';
import { connectKafka } from './kafka.js';
import { accountsRouter } from './routes/accounts.js';
import { filesRouter } from './routes/files.js';
import { signedUploadRouter } from './routes/signedUpload.js';
import { uploadsRouter } from './routes/uploads.js';
import { playRouter } from './routes/play.js';
import { adminDocsRouter, publicDocsRouter } from './routes/docs.js';
import { adminUsersRouter } from './routes/adminUsers.js';
import { adminMediaRouter } from './routes/adminMedia.js';

await connectDb();
await connectRedis();
await connectKafka();

const app = express();

// Upload routers FIRST: uploads must arrive as a raw stream,
// before any JSON body parser (in accountsRouter) could touch them.
app.use(filesRouter);
app.use(signedUploadRouter);
app.use(uploadsRouter);
app.use(playRouter);
app.use(publicDocsRouter);
app.use('/admin', adminDocsRouter);
app.use('/admin/users', adminUsersRouter);
app.use('/admin/media', adminMediaRouter);
app.use(accountsRouter);

app.listen(process.env.PORT, () => {
  console.log(`Gateway running on http://localhost:${process.env.PORT}`);
});