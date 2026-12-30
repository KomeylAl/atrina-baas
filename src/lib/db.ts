import { PrismaClient } from '@prisma/client'

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined
}

// Log queries only in development — query logging in production is noisy and
// can leak data into stdout.
const isProd = process.env.NODE_ENV === 'production';

export const db =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: isProd ? [] : ['query'],
  })

if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = db