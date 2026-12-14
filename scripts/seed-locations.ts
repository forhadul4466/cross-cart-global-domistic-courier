import mongoose from 'mongoose';
import { Division, District, Upazila, Area, PostalCode } from '../src/infrastructure/database/models/address.js';
import { config } from '../src/config/index.js';

// Bangladesh location data
const divisions = [
  { name: 'Barishal', nameBn: 'বরিশাল', code: 'BAR' },
  { name: 'Chattogram', nameBn: 'চট্টগ্রাম', code: 'CTG' },
  { name: 'Dhaka', nameBn: 'ঢাকা', code: 'DHA' },
  { name: 'Khulna', nameBn: 'খুলনা', code: 'KHL' },
  { name: 'Mymensingh', nameBn: 'ময়মনসিংহ', code: 'MYM' },
  { name: 'Rajshahi', nameBn: 'রাজশাহী', code: 'RAJ' },
  { name: 'Rangpur', nameBn: 'রংপুর', code: 'RAN' },
  { name: 'Sylhet', nameBn: 'সিলেট', code: 'SYL' },
];

const data: any = {
  barishal: {
    division: 'Barishal',
    districts: [
      { name: 'Barguna', nameBn: 'বরগুনা', code: 'BARG', areas: ['barguna area', 'amtail', 'bamna', 'barguna government college', 'barguna sadar', 'barguna west police farry', 'betagi', 'darul ulum', 'kakchira', 'nali bandar', 'patharghata'] },
      { name: 'Barishal', nameBn: 'বরিশাল', code: 'BSL', areas: ['barishal-town area', 'barishal kazipara', 'barishal sadar', 'bibir pukur', 'bukhainagar', 'chahutpur', 'jaguarhat', 'kashipur', 'kawnia', 'moth baria', 'natun bazar', 'patang', 'rajmahal', 'rupatali', 'sadar upazila', 'sagardi', 'saheberhat', 'sugandia', 'taltali', 'tia khali', 'barajalia area', 'barajalia sadar', 'osman manjil', 'gouranadi area', 'batajor', 'gouranadi launch ghat', 'gouranadi sadar', 'kashemabad', 'mirdha market', 'tarki bandar', 'mehendiganj area', 'langutia', 'laskarpur', 'mehendiganj sadar', 'nalgora', 'ulania', 'muladi area', 'bara madhab rayer char', 'charkalekhan', 'kazirchar', 'muladi sadar', 'agailjhara area', 'agailjhara bazar', 'agailjhara sadar', 'gaila', 'paisarhat', 'babuganj area', 'babuganj sadar', 'babuganj cadet college', 'chandpasha', 'dehergoti', 'guthia', 'madhabpasha', 'nizamuddin college', 'rahamatpur', 'thakur mallik', 'sahebganj area', 'charamandi', 'kalaskati', 'padri shibpur', 'sahebganj ', 'shialguni', 'barishal-uzirpur area', 'dakuarhat', 'dhamura', 'jugirkanda', 'shikarpur', 'uzirpur bazar', 'uzirpur sadar', 'wazirpur bazar'] },
      { name: 'Bhola', nameBn: 'ভোলা', code: 'BHOLA', areas: ['bhola area', 'abhohawa office road', 'ali nagar', 'bangla school mor', 'banker hat', 'bhola bapta', 'bhola boys school road', 'bhola central post office', 'bhola college road', 'bhola girls college road', 'bhola natun bazar', 'bhola pranishompod road', 'bhola sadar', 'bhola sadar hospital road', 'bhola ukil para', 'borhanuddin upo', 'charfashion', 'chornoyabad', 'chorshami', 'daurihat', 'dorga road', 'doulatkhan', 'dularhat', 'gazaria', 'hajipur', 'hajirhat', 'hatshoshiganj', 'jamiralota', 'joynagar', 'kalibari road', 'kalikhola road', 'kiramatganj', 'lalmohan upo', 'mirzakalu', 'mostofa kamal bus stand', 'nasir mazi', 'new elisha bus stand', 'nobi pur', 'old elisha bus stand', 'p.t.i. road', 'pouro khathali', 'roton pur', 'sodurchar ', 'tulatoli', 'western para'] },
      { name: 'Jhalokati', nameBn: 'ঝালকাঠি', code: 'JHAL', areas: ['jhalokati area', 'amua', 'baukathi', 'beerkathi', 'gabha', 'jhalokati sadar', 'kathalia', 'nabagram', 'nalchhiti', 'naimatee', 'rajapur', 'shekherhat', 'shoulajalia'] },
      { name: 'Patuakhali', nameBn: 'পটুয়াখালী', code: 'PAT', areas: ['patuakhali area', 'bagabandar', 'bauphal', 'birpasha', 'dashmina', 'dumkee', 'galachipa', 'gazipur bandar', 'hetalia badhghat', 'kalaia', 'kalishari', 'katpotti', 'khepupara', 'mahipur', 'mirjaganj sarak', 'mitha pukur par', 'moukaran', 'mukul cinema hall', 'nobab para', 'patuakhali banani', 'patuakhali jailkhana road', 'patuakhali medical college hospital', 'patuakhali notun bazar', 'patuakhali pourosova', 'patuakhali puran bazar', 'patuakhali sadar', 'patuakhali shilpokola academy', 'rahimabad', 'subidkhali'] },
      { name: 'Pirojpur', nameBn: 'পিরোজপুর', code: 'PIR', areas: ['pirojpur area', 'amla para', 'banaripara', 'betmor natun hat', 'bhandaria', 'bolaka club road', 'bolassor bridge', 'boro mosjid', 'c.i para', 'chakhar', 'damudar bridge', 'darus sunnat', 'dhaoa', 'dokhin shikar pur', 'dopa bara', 'duppasa', 'gulishakhali', 'halta', 'hularhat', 'jalabari', 'jolagati', 'joykul', 'kanudashkathi', 'kaukhali', 'kaurikhara', 'keundia', 'masim pur', 'matani road', 'mathbaria', 'mohila college road', 'muchi para', 'nazirpur', 'nirer goli', 'parerhat', 'pirojpur adarsha para', 'pirojpur boropul', 'pirojpur bot tola', 'pirojpur college road', 'pirojpur dc office', 'pirojpur judge court', 'pirojpur lged', 'pirojpur new bus stand', 'pirojpur p.t.i road', 'pirojpur palpara', 'pirojpur police line', 'pirojpur police station', 'pirojpur post office', 'pirojpur pouro shoshan', 'pirojpur puran pouroshova road', 'pirojpur sadar', 'pirojpur sadar hospital', 'pirojpur sadar thana', 'pirojpur surgicare', 'pirojpur town club', 'pirojpur ukil para', 'rajar hat', 'sheik para', 'shikha office', 'shilarganj', 'sriramkathi', 'swarupkathi', 'tiarkhali', 'tushkhali', 'yasinkhar pol'] },
    ]
  }
};

async function seed() {
  try {
    await mongoose.connect(config.database.uri);
    console.log('Connected to DB');

    // Clear existing
    await Division.deleteMany({});
    await District.deleteMany({});
    await Upazila.deleteMany({});
    await Area.deleteMany({});
    await PostalCode.deleteMany({});

    // Create divisions
    const divMap = new Map();
    for (const d of divisions) {
      const doc = await Division.create({ name: d.name, nameBn: d.nameBn, code: d.code, isActive: true, sortOrder: 0 });
      divMap.set(d.name, doc._id);
    }
    console.log('Divisions created');

    // Barishal
    const barishalDivId = divMap.get('Barishal');
    for (const dist of data.barishal.districts) {
      const distDoc = await District.create({ divisionId: barishalDivId, name: dist.name, nameBn: dist.nameBn, code: dist.code, isActive: true, sortOrder: 0 });
      for (const areaName of dist.areas) {
        await Area.create({ thanaId: distDoc._id, name: areaName, nameBn: areaName, code: areaName.substring(0, 10).toUpperCase().replace(/[^A-Z]/g, ''), isActive: true, sortOrder: 0, postalCodes: [] });
      }
    }
    console.log('Barishal seeded');

    console.log('Seeding completed');
    await mongoose.disconnect();
  } catch (e) {
    console.error(e);
    process.exit(1);
  }
}

seed();
