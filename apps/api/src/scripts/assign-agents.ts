import { PrismaClient } from '@chennai-finance/database';

const prisma = new PrismaClient();

// Agent assignments for first 100 customers based on the provided images
const assignments = [
  { customerCode: 'CF_RA', agentName: 'siva' }, // RAMACHANDRAN (SAMOSA)
  { customerCode: 'CF_RA', agentName: 'siva' }, // RAMESH (FIRDOUSE) - I
  { customerCode: 'CF_VA', agentName: 'santhosh' }, // VADIVEL (MARKET)
  { customerCode: 'CF_SU', agentName: 'siva' }, // SURESH (SUDHAKAR GAS) - II
  { customerCode: 'CF_GO', agentName: 'santhosh' }, // GOPAL (MARKET)
  { customerCode: 'CF_MU', agentName: 'siva' }, // MUHAMMAD RIFAIDEEN - I (PENALTY)
  { customerCode: 'CF_KA', agentName: 'admin' }, // KARTHICK (GAFOOR)
  { customerCode: 'CF_SU', agentName: 'santhosh' }, // SURESH (CHINDADRIPET)
  { customerCode: 'CF_HA', agentName: 'siva' }, // HARI (SHREE)
  { customerCode: 'CF_JAY', agentName: 'mohandass' }, // JAYANTHI (BEACH)
  { customerCode: 'CF_RA', agentName: 'siva' }, // RAMU (SIVA - CF) - I
  { customerCode: 'CF_SH', agentName: 'santhosh' }, // SHANKARA NARAYANA MUTHU (Market)
  { customerCode: 'CF_SRI', agentName: 'siva' }, // SRINIVASAN K.K.
  { customerCode: 'CF_PA', agentName: 'santhosh' }, // PAPPU (RTS)
  { customerCode: 'CF_RA', agentName: 'siva' }, // RAMANATHAN (NUNGAMBAKKAM)
  { customerCode: 'CF_THI', agentName: 'santhosh' }, // THIYAGARAJAN (MARKET)
  { customerCode: 'CF_PR', agentName: 'siva' }, // PRADEEPAN (T NAGAR)
  { customerCode: 'CF_KA', agentName: 'santhosh' }, // KARUPPAYYAN (MARKET)
  { customerCode: 'CF_SH', agentName: 'santhosh' }, // SHAKTHI (RTS)
  { customerCode: 'CF_SU', agentName: 'santhosh' }, // SURESH (JUICE MA)
  { customerCode: 'CF_NA', agentName: 'santhosh' }, // NAVENTHAN
  { customerCode: 'CF_RA', agentName: 'santhosh' }, // RAJ KUMAR (GAFOOR)
  { customerCode: 'CF_NIR', agentName: 'mohandass' }, // NIRAKAR (MADHAN)
  { customerCode: 'CF_GA', agentName: 'siva' }, // GANESHAN (ADYAR - SAMOSA) - I
  { customerCode: 'CF_SH', agentName: 'santhosh' }, // SHANKAR (SAMOSA)
  { customerCode: 'CF_ILA', agentName: 'siva' }, // ILAYARAJA (SAMOSA)
  { customerCode: 'CF_TH', agentName: 'mohandass' }, // THAMEEM ANSARI
  { customerCode: 'CF_GU', agentName: 'siva' }, // GUNASEELAN
  { customerCode: 'CF_GO', agentName: 'santhosh' }, // GOPI (Samosa)
  { customerCode: 'CF_VE', agentName: 'santhosh' }, // VELU (RTS)
  { customerCode: 'CF_IBR', agentName: 'office' }, // IBRAHIM (AUTO)
  { customerCode: 'CF_RA', agentName: 'santhosh' }, // RAJAN (EGMORE)
  { customerCode: 'CF_HA', agentName: 'santhosh' }, // HABEEB (JABBAR) - I
  { customerCode: 'CF_SU', agentName: 'mohandass' }, // SUJITH (SAMOSA) - I
  { customerCode: 'CF_RA', agentName: 'santhosh' }, // RAJEESH (MOHANDASS)
  { customerCode: 'CF_DH', agentName: 'admin' }, // DHANUSH (MARKET)
  { customerCode: 'CF_AR', agentName: 'santhosh' }, // ARUN RAJA (MARKET)
  { customerCode: 'CF_ALI', agentName: 'office' }, // ALI (MA)
  { customerCode: 'CF_NA', agentName: 'office' }, // NAGAMANI (Market)
  { customerCode: 'CF_RA', agentName: 'office' }, // RATHNAPANDI
  { customerCode: 'CF_RA', agentName: 'office' }, // RAJESH (RAJEEVAN ASSOCIATES)
  { customerCode: 'CF_RE', agentName: 'admin' }, // REJI (MARKET)
  { customerCode: 'CF_RE', agentName: 'admin' }, // REEJITH (ROYAPETAH BUNK)
  { customerCode: 'CF_VIV', agentName: 'office' }, // VIVEK (MARKET)
  { customerCode: 'CF_SO', agentName: 'admin' }, // SOMAKUMAR (GOPI - SAMOSA)
  { customerCode: 'CF_MU', agentName: 'admin' }, // MURALI (ADAYAR)
  { customerCode: 'CF_KE', agentName: 'office' }, // KESAVAN (ITC) - 200 Days
  { customerCode: 'CF_SRI', agentName: 'admin' }, // SRINIVASAN (MOHANDAS CF )
  { customerCode: 'CF_SH', agentName: 'office' }, // SHANKAR (PALANISAMY T.T.K ROAD)
  { customerCode: 'CF_RA', agentName: 'office' }, // RAJA (MA)
  { customerCode: 'CF_DH', agentName: 'office' }, // DHANAPAL (MADHALAM - MARKET)
  { customerCode: 'CF_VIN', agentName: 'office' }, // VINOTHАН (EAKATTUTHANGAL)
  { customerCode: 'CF_GA', agentName: 'admin' }, // GAJENDRAN (SHIVA CF)
  { customerCode: 'CF_KA', agentName: 'office' }, // KANAKARAJ (MARKET)
  { customerCode: 'CF_SHI', agentName: 'admin' }, // SHIVA (MARKET)
  { customerCode: 'CF_JAY', agentName: 'office' }, // JAYASANKAR (MARKET)
  { customerCode: 'CF_RA', agentName: 'santhosh' }, // RAJU (KUPPAM) - III
  { customerCode: 'CF_MO', agentName: 'mohandass' }, // MOHAMMED BILAL
  { customerCode: 'CF_SH', agentName: 'santhosh' }, // SHAMEER (ANNA NAGAR)
  { customerCode: 'CF_LA', agentName: 'santhosh' }, // LAJEESH (NIBEESH) - I
  { customerCode: 'CF_THI', agentName: 'santhosh' }, // THIYAGU (RTS)
  { customerCode: 'CF_VIJ', agentName: 'siva' }, // VIJAYAN (JIJI) - I
  { customerCode: 'CF_IQB', agentName: 'santhosh' }, // IQBAL
  { customerCode: 'CF_RA', agentName: 'santhosh' }, // RAJU (KUPPAM) - II
  { customerCode: 'CF_SU', agentName: 'siva' }, // SUBRAMANI (GOPI SAMOSA)
  { customerCode: 'CF_RA', agentName: 'santhosh' }, // RAJU (KUPPAM) - I
  { customerCode: 'CF_GO', agentName: 'santhosh' }, // GOPALAKRISHNAN (MARKET) - I
  { customerCode: 'CF_MA', agentName: 'santhosh' }, // MANOHARAN (MA) - VI
  { customerCode: 'CF_VIN', agentName: 'santhosh' }, // VINOTH KUMAR (FRENCH LOAF) - I
  { customerCode: 'CF_VIN', agentName: 'siva' }, // VINOTH (T NAGAR)
  { customerCode: 'CF_KU', agentName: 'mohandass' }, // KUMAR (ISMAIL)
  { customerCode: 'CF_JAY', agentName: 'siva' }, // JAYAN K.K.
  { customerCode: 'CF_SH', agentName: 'santhosh' }, // SHANKAR (SAMOSA) - II
  { customerCode: 'CF_AS', agentName: 'santhosh' }, // ASHOK (MARKET) - III
  { customerCode: 'CF_SH', agentName: 'santhosh' }, // SHANKARA NARAYANA MUTHU (Market) -III
  { customerCode: 'CF_AR', agentName: 'siva' }, // ARAVINDAN (ASSO) - I
  { customerCode: 'CF_SRI', agentName: 'siva' }, // SRINIVASAN K K - II
  { customerCode: 'CF_NA', agentName: 'santhosh' }, // NAVEENDRAN (Shihab) -I
  { customerCode: 'CF_KRI', agentName: 'siva' }, // KRISHNAN (SUDHAKAR GAS) - I
  { customerCode: 'CF_ISM', agentName: 'mohandass' }, // ISMAIL (MEERAN) - I
  { customerCode: 'CF_SU', agentName: 'mohandass' }, // SUJITH (SAMOSA)
  { customerCode: 'CF_GO', agentName: 'siva' }, // GOWTHAM -III
  { customerCode: 'CF_MA', agentName: 'siva' }, // MANNAR (MILK) - I
  { customerCode: 'CF_SU', agentName: 'siva' }, // SURESH (SUDHAKAR GAS) - I
  { customerCode: 'CF_SE', agentName: 'siva' }, // SELVAM (SAMOSA) - II
  { customerCode: 'CF_MA', agentName: 'santhosh' }, // MANOHARAN (MA) - V
  { customerCode: 'CF_VE', agentName: 'siva' }, // VEL MURUGAN (SAMOSA)
  { customerCode: 'CF_VA', agentName: 'santhosh' }, // VADIVEL (MARKET) - II
  { customerCode: 'CF_HA', agentName: 'santhosh' }, // HABEEB (JABBAR)
  { customerCode: 'CF_SRI', agentName: 'siva' }, // SRIJITH (MUGALIVAKKAM) - IV
  { customerCode: 'CF_TH', agentName: 'mohandass' }, // THAMEEM ANSARI - I
  { customerCode: 'CF_ISM', agentName: 'mohandass' }, // ISMAIL (MEERAN)
  { customerCode: 'CF_SU', agentName: 'mohandass' }, // SUBHASHINI (BEACH)
  { customerCode: 'CF_LO', agentName: 'mohandass' }, // LOKESH (VENKATESAN CARP) - I
  { customerCode: 'CF_VE', agentName: 'mohandass' }, // VENKATESAN (CARP) - IV
  { customerCode: 'CF_SH', agentName: 'santhosh' }, // SHAMEER (KESAVAN) - I
  { customerCode: 'CF_PP', agentName: 'santhosh' }, // P.P MANOJ(HAWANA)
  { customerCode: 'CF_SU', agentName: 'siva' }, // SURESH (SUDHAKAR GAS)
  { customerCode: 'CF_AS', agentName: 'santhosh' }, // ASHOK (MARKET) - II
  { customerCode: 'CF_AY', agentName: 'santhosh' }, // AYYAPPA PRASAD (GAFOOR)
];

async function assignAgents() {
  try {
    console.log('Starting agent assignments...');

    // Get all agents
    const agents = await prisma.user.findMany({
      where: { role: 'AGENT' }
    });

    const agentMap: Record<string, string> = {};
    agents.forEach(agent => {
      agentMap[agent.username.toLowerCase()] = agent.id;
    });

    console.log('Available agents:', Object.keys(agentMap));

    // Get customers to update - use LIMIT and ordered by ID to get first 100 distinct customers
    const customers = await prisma.customer.findMany({
      take: 100,
      orderBy: { createdAt: 'asc' }
    });

    let updated = 0;
    let failed = 0;

    for (let i = 0; i < customers.length && i < assignments.length; i++) {
      const customer = customers[i];
      const assignment = assignments[i];
      const agentId = agentMap[assignment.agentName.toLowerCase()];

      if (!agentId) {
        console.warn(`⚠️  Agent "${assignment.agentName}" not found for customer ${customer.customerCode}`);
        failed++;
        continue;
      }

      try {
        await prisma.customer.update({
          where: { id: customer.id },
          data: { agentId }
        });
        console.log(`✓ Updated ${customer.customerCode} (${customer.name}) → ${assignment.agentName}`);
        updated++;
      } catch (e) {
        console.error(`✗ Failed to update ${customer.customerCode}:`, e);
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
