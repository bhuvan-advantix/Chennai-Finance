import { PrismaClient } from '@chennai-finance/database';

const prisma = new PrismaClient();

// Agent assignments for customers 101-252 based on the provided customer list
const assignments = [
  { customerName: 'MANOHARAN (MA) - IV', agentName: 'admin' },
  { customerName: 'MANOHARAN (MA) - V', agentName: 'santhosh' },
  { customerName: 'MANOHARAN (MA) - VI', agentName: 'santhosh' },
  { customerName: 'MANOJ I (MANAPAKKAM)', agentName: 'office' },
  { customerName: 'MEERA GANI - I', agentName: 'admin' },
  { customerName: 'MEHROOF', agentName: 'siva' },
  { customerName: 'MKB', agentName: 'santhosh' },
  { customerName: 'MKB (GAFOOR) - II', agentName: 'office' },
  { customerName: 'MKB (RAVI)', agentName: 'siva' },
  { customerName: 'MKB - II', agentName: 'santhosh' },
  { customerName: 'MOHAMMED BILAL', agentName: 'mohandass' },
  { customerName: 'MOHANDASS (CHIPS) - I', agentName: 'admin' },
  { customerName: 'MUHAMMAD BILAL - I', agentName: 'admin' },
  { customerName: 'MUHAMMAD RIFAIDEEN', agentName: 'siva' },
  { customerName: 'MUHAMMAD RIFAIDEEN - I (PENALTY)', agentName: 'siva' },
  { customerName: 'MUNIYASAMY (NUNGAMBAKKAM)', agentName: 'admin' },
  { customerName: 'MURALI (ADAYAR)', agentName: 'admin' },
  { customerName: 'MURUGAN (VEG)', agentName: 'admin' },
  { customerName: 'MUTHU (SUDHAKAR GAS)', agentName: 'siva' },
  { customerName: 'MUTHUDURAI', agentName: 'siva' },
  { customerName: 'NAGAMANI (Market)', agentName: 'office' },
  { customerName: 'NAGAMANI (SUDHAKAR GAS)', agentName: 'siva' },
  { customerName: 'NALLATHAMBI (SAMOSA)', agentName: 'admin' },
  { customerName: 'NATARAJAN (DHANUSH MARKET) -I', agentName: 'santhosh' },
  { customerName: 'NATARAJAN (MARKET) -I', agentName: 'santhosh' },
  { customerName: 'NAVEENDRAN (Shihab)', agentName: 'office' },
  { customerName: 'NAVEENDRAN (Shihab) -I', agentName: 'santhosh' },
  { customerName: 'NAVENTHAN', agentName: 'santhosh' },
  { customerName: 'NAVENTHAN - II', agentName: 'admin' },
  { customerName: 'NIJEESH (MA)', agentName: 'santhosh' },
  { customerName: 'NIRAKAR (MADHAN)', agentName: 'mohandass' },
  { customerName: 'NIRAKAR (MADHAN) - I', agentName: 'admin' },
  { customerName: 'P.P MANOJ(HAWANA)', agentName: 'santhosh' },
  { customerName: 'PALANIVEL RAJA (MARKET) - III', agentName: 'santhosh' },
  { customerName: 'PALANIVEL RAJA (MARKET) -II', agentName: 'santhosh' },
  { customerName: 'PAPPU (RTS)', agentName: 'santhosh' },
  { customerName: 'PAPPU (RTS) - I', agentName: 'admin' },
  { customerName: 'PRADEEPAN (NUNGAMBAKKAM)', agentName: 'siva' },
  { customerName: 'PRADEEPAN (NUNGAMBAKKAM) - II', agentName: 'siva' },
  { customerName: 'PRADEEPAN (T NAGAR)', agentName: 'siva' },
  { customerName: 'PRADEEPAN (T.NAGAR) - I', agentName: 'admin' },
  { customerName: 'PRASANTH (MINI)', agentName: 'office' },
  { customerName: 'RAJ KUMAR (GAFOOR)', agentName: 'santhosh' },
  { customerName: 'RAJA (MA)', agentName: 'office' },
  { customerName: 'RAJADURAI (DHANUSH)', agentName: 'santhosh' },
  { customerName: 'RAJAN (EGMORE)', agentName: 'santhosh' },
  { customerName: 'RAJEESH (MOHANDAS CHIPS) - III', agentName: 'admin' },
  { customerName: 'RAJEESH (MOHANDAS CHIPS) - IV', agentName: 'admin' },
  { customerName: 'RAJEESH (MOHANDASS)', agentName: 'santhosh' },
  { customerName: 'RAJEEVAN (Asso - Nandus)', agentName: 'siva' },
  { customerName: 'RAJEEVAN (DEVI)', agentName: 'santhosh' },
  { customerName: 'RAJEEVAN (SASI OOTY)', agentName: 'siva' },
  { customerName: 'RAJEEVAN (T.Nagar)', agentName: 'siva' },
  { customerName: 'RAJESH (CHOOLAI) ASSO', agentName: 'santhosh' },
  { customerName: 'RAJESH (RAJEEVAN ASSOCIATES)', agentName: 'office' },
  { customerName: 'RAJKUMAR (GAFOOR)', agentName: 'office' },
  { customerName: 'RAJU (KUPPAM)', agentName: 'office' },
  { customerName: 'RAJU (KUPPAM) - I', agentName: 'santhosh' },
  { customerName: 'RAJU (KUPPAM) - II', agentName: 'santhosh' },
  { customerName: 'RAJU (KUPPAM) - III', agentName: 'santhosh' },
  { customerName: 'RAJU (KUPPAM)-VI', agentName: 'admin' },
  { customerName: 'RAJU (Kuppam) - V', agentName: 'admin' },
  { customerName: 'RAMACHANDRAN (SAMOSA)', agentName: 'siva' },
  { customerName: 'RAMACHANDRAN (SAMOSA) - I', agentName: 'admin' },
  { customerName: 'RAMANATHAN (NUNGAMBAKKAM)', agentName: 'siva' },
  { customerName: 'RAMANATHAN (NUNGAMBAKKAM) - I', agentName: 'admin' },
  { customerName: 'RAMESH (FIRDOUSE)', agentName: 'siva' },
  { customerName: 'RAMESH (FIRDOUSE) - I', agentName: 'siva' },
  { customerName: 'RAMU (SIVA - CF)', agentName: 'siva' },
  { customerName: 'RAMU (SIVA - CF) - I', agentName: 'siva' },
  { customerName: 'RANJITH (Adayar)', agentName: 'admin' },
  { customerName: 'RATHNAPANDI', agentName: 'office' },
  { customerName: 'REEJITH (ROYAPETAH BUNK)', agentName: 'admin' },
  { customerName: 'REJI (MARKET)', agentName: 'admin' },
  { customerName: 'SAJEEVAN (HAWANA)', agentName: 'santhosh' },
  { customerName: 'SELVAM (SAMOSA) - I', agentName: 'office' },
  { customerName: 'SELVAM (SAMOSA) - II', agentName: 'siva' },
  { customerName: 'SHAKTHI (RTS)', agentName: 'santhosh' },
  { customerName: 'SHAKTHI (RTS) - I', agentName: 'admin' },
  { customerName: 'SHAMEER (ANNA NAGAR)', agentName: 'santhosh' },
  { customerName: 'SHAMEER (KESAVAN) - I', agentName: 'santhosh' },
  { customerName: 'SHAMEER KESAVAN', agentName: 'office' },
  { customerName: 'SHANKAR (PALANISAMY T.T.K ROAD)', agentName: 'office' },
  { customerName: 'SHANKAR (SAMOSA)', agentName: 'santhosh' },
  { customerName: 'SHANKAR (SAMOSA) - I', agentName: 'admin' },
  { customerName: 'SHANKAR (SAMOSA) - II', agentName: 'santhosh' },
  { customerName: 'SHANKARA NARAYANA MUTHU (Market)', agentName: 'santhosh' },
  { customerName: 'SHANKARA NARAYANA MUTHU (Market) -II', agentName: 'admin' },
  { customerName: 'SHANKARA NARAYANA MUTHU (Market) -III', agentName: 'santhosh' },
  { customerName: 'SHEKHAR (MARKET) - II', agentName: 'santhosh' },
  { customerName: 'SHIHABUDHEEN', agentName: 'santhosh' },
  { customerName: 'SHIVA (MARKET)', agentName: 'admin' },
  { customerName: 'SIVA SHANMUGHAM (Market)', agentName: 'admin' },
  { customerName: 'SOMAKUMAR (GOPI - SAMOSA)', agentName: 'admin' },
  { customerName: 'SRIJITH (MUGALIVAKKAM) - IV', agentName: 'admin' },
  { customerName: 'SRIJITH (Mugalivakkam) - III', agentName: 'admin' },
  { customerName: 'SRIJITH (Mugalivakkam) -IV', agentName: 'admin' },
  { customerName: 'SRIJITH (Mugalivakkam) -V', agentName: 'admin' },
  { customerName: 'SRINIVASAN (MOHANDAS CF .)', agentName: 'admin' },
  { customerName: 'SRINIVASAN K K - I', agentName: 'admin' },
  { customerName: 'SRINIVASAN K K - II', agentName: 'siva' },
  { customerName: 'SRINIVASAN K.K.', agentName: 'siva' },
  { customerName: 'SUBHASHINI (BEACH)', agentName: 'mohandass' },
  { customerName: 'SUBRAMANI (ASSO)', agentName: 'office' },
  { customerName: 'SUBRAMANI (GOPI SAMOSA)', agentName: 'siva' },
  { customerName: 'SUBRAMANI (GOPI) - I', agentName: 'admin' },
  { customerName: 'SUDHAKAR (GAS) -I', agentName: 'admin' },
  { customerName: 'SUDHAKARM (GAS)', agentName: 'siva' },
  { customerName: 'SUJI (NAVO)', agentName: 'santhosh' },
  { customerName: 'SUJITH (SAMOSA)', agentName: 'mohandass' },
  { customerName: 'SUJITH (SAMOSA) - I', agentName: 'mohandass' },
  { customerName: 'SUJITH (SAMOSA) - III', agentName: 'admin' },
  { customerName: 'SUJITH (SAMOSA) - IV', agentName: 'admin' },
  { customerName: 'SURESH (CHINDADRIPET)', agentName: 'santhosh' },
  { customerName: 'SURESH (CHINDADRIPET) - II', agentName: 'santhosh' },
  { customerName: 'SURESH (JUICE MA)', agentName: 'santhosh' },
  { customerName: 'SURESH (JUICE MA) - I', agentName: 'admin' },
  { customerName: 'SURESH (SUDHAKAR GAS)', agentName: 'siva' },
  { customerName: 'SURESH (SUDHAKAR GAS) - I', agentName: 'siva' },
  { customerName: 'SURESH (SUDHAKAR GAS) - II', agentName: 'siva' },
  { customerName: 'SURESH (SUDHAKAR GAS) - IV', agentName: 'admin' },
  { customerName: 'THAMEEM ANSARI', agentName: 'mohandass' },
  { customerName: 'THAMEEM ANSARI - I', agentName: 'mohandass' },
  { customerName: 'THAMEEM ANSARI - II', agentName: 'admin' },
  { customerName: 'THAMEEM ANSARI - III', agentName: 'admin' },
  { customerName: 'THIYAGARAJAN (MARKET)', agentName: 'santhosh' },
  { customerName: 'THIYAGU (RTS)', agentName: 'santhosh' },
  { customerName: 'VADIVEL (MARKET)', agentName: 'santhosh' },
  { customerName: 'VADIVEL (MARKET) - I', agentName: 'admin' },
  { customerName: 'VADIVEL (MARKET) - II', agentName: 'santhosh' },
  { customerName: 'VEL MURUGAN (SAMOSA)', agentName: 'siva' },
  { customerName: 'VELU (AMBULANCE)', agentName: 'office' },
  { customerName: 'VELU (RTS)', agentName: 'santhosh' },
  { customerName: 'VELU (RTS) - I', agentName: 'admin' },
  { customerName: 'VENKATESAN (CARP) - IV', agentName: 'mohandass' },
  { customerName: 'VIBEESH (TAMBARAM)', agentName: 'office' },
  { customerName: 'VIGNESH (CHANDRAN BINDU) - I', agentName: 'santhosh' },
  { customerName: 'VIGNESH (CHANDRAN BINDU) - II', agentName: 'santhosh' },
  { customerName: 'VIGNESH (CHANDRAN BINDU) - III', agentName: 'santhosh' },
  { customerName: 'VIJAYAKUMAR', agentName: 'santhosh' },
  { customerName: 'VIJAYAN (JIJI) - I', agentName: 'siva' },
  { customerName: 'VIJAYAN (Jiji) - II', agentName: 'admin' },
  { customerName: 'VIJAYAN (Jiji) - III', agentName: 'siva' },
  { customerName: 'VIJEESH KUMAR', agentName: 'admin' },
  { customerName: 'VINOTH (T NAGAR)', agentName: 'office' },
  { customerName: 'VINOTH (MADHAN)', agentName: 'admin' },
  { customerName: 'VINOTH (T NAGAR)', agentName: 'siva' },
  { customerName: 'VINOTH KUMAR (FRENCH LOAF)', agentName: 'office' },
  { customerName: 'VINOTH KUMAR (FRENCH LOAF) - I', agentName: 'santhosh' },
  { customerName: 'VINOTHAN (EAKATTUTHANGAL)', agentName: 'office' },
  { customerName: 'VIVEK (MARKET)', agentName: 'office' },
  { customerName: 'ZAHEER (BISCUIT)', agentName: 'siva' },
];

async function assignAgents() {
  try {
    console.log('Starting agent assignments for customers 101-252...');

    // Get all agents
    const agents = await prisma.user.findMany({
      where: { role: 'AGENT' }
    });

    const agentMap: Record<string, string> = {};
    agents.forEach(agent => {
      agentMap[agent.username.toLowerCase()] = agent.id;
    });

    console.log('Available agents:', Object.keys(agentMap));

    // Get customers 101-252 - skip first 100, take next 152
    const customers = await prisma.customer.findMany({
      skip: 100,
      take: 152,
      orderBy: { createdAt: 'asc' }
    });

    console.log(`Found ${customers.length} customers to assign`);

    let updated = 0;
    let failed = 0;

    for (let i = 0; i < customers.length && i < assignments.length; i++) {
      const customer = customers[i];
      const assignment = assignments[i];
      const agentId = agentMap[assignment.agentName.toLowerCase()];

      if (!agentId) {
        console.warn(`⚠️  Agent "${assignment.agentName}" not found for customer ${customer.name}`);
        failed++;
        continue;
      }

      try {
        await prisma.customer.update({
          where: { id: customer.id },
          data: { agentId }
        });
        console.log(`✓ Updated ${customer.name} → ${assignment.agentName}`);
        updated++;
      } catch (e) {
        console.error(`✗ Failed to update ${customer.name}:`, e);
        failed++;
      }
    }

    console.log(`\n✅ Assignment complete: ${updated} updated, ${failed} failed`);
  } catch (error) {
    console.error('Error:', error);
  } finally {
    await prisma.$disconnect();
  }
}

assignAgents();
