import { PrismaClient } from '@chennai-finance/database';

const prisma = new PrismaClient();

async function main() {
  const users = await prisma.user.findMany({ where: { role: 'AGENT' }, select: { id: true, username: true } });
  console.log('Available agents:');
  users.forEach(u => console.log(`- ${u.username} (id: ${u.id})`));
  await prisma.$disconnect();
}
main();
