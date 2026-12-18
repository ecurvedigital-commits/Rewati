import { execSync } from 'child_process';
import dns from 'dns';
import mongoose from 'mongoose';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';

/**
 * Configure DNS servers dynamically for Node on Windows
 */
function configureDns() {
  if (process.platform === 'win32') {
    try {
      const output = execSync('powershell -NoProfile -Command "(Get-DnsClientServerAddress -AddressFamily IPv4).ServerAddresses"', { encoding: 'utf8' });
      const ips = output.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
      dns.setServers(Array.from(new Set([...ips, '8.8.8.8', '1.1.1.1', '8.8.4.4'])));
    } catch {
      dns.setServers(['8.8.8.8', '1.1.1.1', '8.8.4.4']);
    }
  }
}

/**
 * Connect to the Rewati MongoDB database.
 * @returns {Promise<typeof mongoose>}
 */
export async function connectDb() {
  try {
    configureDns();

    mongoose.set('strictQuery', true);
    mongoose.set('autoIndex', env.NODE_ENV !== 'production');

    const conn = await mongoose.connect(env.MONGODB_URI, {
      dbName: env.MONGODB_DB_NAME,
      serverSelectionTimeoutMS: 15000,
      maxPoolSize: 10,
    });

    const dbMode = env.NODE_ENV === 'production' ? 'PRODUCTION' : 'DEVELOPMENT';
    const activeDbName = conn.connection.db ? conn.connection.db.databaseName : env.MONGODB_DB_NAME;

    logger.info(
      { dbEnvironment: dbMode, dbName: activeDbName },
      `Database environment: ${dbMode} | Connected to database: "${activeDbName}"`
    );

    // Stock writes use multi-document transactions, which need a replica set (Atlas, or `npm run db:local`)
    try {
      const hello = await conn.connection.db.admin().command({ hello: 1 });
      if (!hello.setName && hello.msg !== 'isdbgrid') {
        logger.warn(
          'Connected MongoDB is a standalone server. Create/update operations need a replica set: ' +
            'run `npm run db:local` and use MONGODB_URI=mongodb://127.0.0.1:27018/rewati?replicaSet=rewati-rs, or use MongoDB.'
        );
      }
    } catch {
      // Topology check is informational only
    }
    return conn;
  } catch (error) {
    logger.error({ reason: error.message }, 'Failed to connect to MongoDB');
    throw error;
  }
}

/**
 * Disconnect from MongoDB cleanly.
 * @returns {Promise<void>}
 */
export async function disconnectDb() {
  try {
    await mongoose.disconnect();
    logger.info('Disconnected from MongoDB');
  } catch (error) {
    logger.error({ reason: error.message }, 'Error disconnecting from MongoDB');
  }
}

/**
 * Get current database connection status.
 * @returns {'connected' | 'disconnected'}
 */
export function getDbStatus() {
  return mongoose.connection.readyState === 1 ? 'connected' : 'disconnected';
}

export { withTransaction } from './transaction.js';
