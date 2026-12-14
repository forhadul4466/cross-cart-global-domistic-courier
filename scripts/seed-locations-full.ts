import mongoose from 'mongoose';
import { Division, District, Upazila, Area, PostalCode } from '../src/infrastructure/database/models/address.js';
import { config } from '../src/config/index.js';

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

async function seed() {
  try {
    await mongoose.connect(config.database.uri);
    console.log('Connected to DB');

    await Division.deleteMany({});
    await District.deleteMany({});
    await Upazila.deleteMany({});
    await Area.deleteMany({});
    await PostalCode.deleteMany({});

    const divMap = new Map();
    for (const d of divisions) {
      const doc = await Division.create({ name: d.name, nameBn: d.nameBn, code: d.code, isActive: true, sortOrder: 0 });
      divMap.set(d.name, doc._id);
      console.log('Created division:', d.name);
    }

    // Barishal
    const barishalDivId = divMap.get('Barishal');
    const barishalDists = [
      { name: 'Barguna', nameBn: 'বরগুনা', code: 'BARG' },
      { name: 'Barishal', nameBn: 'বরিশাল', code: 'BSL' },
      { name: 'Bhola', nameBn: 'ভোলা', code: 'BHOLA' },
      { name: 'Jhalokati', nameBn: 'ঝালকাঠি', code: 'JHAL' },
      { name: 'Patuakhali', nameBn: 'পটুয়াখালী', code: 'PAT' },
      { name: 'Pirojpur', nameBn: 'পিরোজপুর', code: 'PIR' },
    ];
    for (const dist of barishalDists) {
      const distDoc = await District.create({ divisionId: barishalDivId, name: dist.name, nameBn: dist.nameBn, code: dist.code, isActive: true, sortOrder: 0 });
      console.log('  Created district:', dist.name);
    }

    // Dhaka
    const dhakaDivId = divMap.get('Dhaka');
    const dhakaDists = [
      { name: 'Dhaka', nameBn: 'ঢাকা', code: 'DHA' },
      { name: 'Faridpur', nameBn: 'ফরিদপুর', code: 'FAR' },
      { name: 'Gazipur', nameBn: 'গাজীপুর', code: 'GAZ' },
      { name: 'Gopalganj', nameBn: 'গোপালগঞ্জ', code: 'GOP' },
      { name: 'Kishoreganj', nameBn: 'কিশোরগঞ্জ', code: 'KIS' },
      { name: 'Madaripur', nameBn: 'মাদারীপুর', code: 'MAD' },
      { name: 'Manikganj', nameBn: 'মানিকগঞ্জ', code: 'MAN' },
      { name: 'Munshiganj', nameBn: 'মুন্সীগঞ্জ', code: 'MUN' },
      { name: 'Narayanganj', nameBn: 'নারায়ণগঞ্জ', code: 'NAR' },
      { name: 'Narsingdi', nameBn: 'নরসিংদী', code: 'NAR2' },
      { name: 'Rajbari', nameBn: 'রাজবাড়ী', code: 'RAJ2' },
      { name: 'Shariatpur', nameBn: 'শরীয়তপুর', code: 'SHA' },
      { name: 'Tangail', nameBn: 'টাঙ্গাইল', code: 'TAN' },
    ];
    for (const dist of dhakaDists) {
      await District.create({ divisionId: dhakaDivId, name: dist.name, nameBn: dist.nameBn, code: dist.code, isActive: true, sortOrder: 0 });
      console.log('  Created district:', dist.name);
    }

    // Chattogram
    const ctgDivId = divMap.get('Chattogram');
    const ctgDists = [
      { name: 'Bandarban', nameBn: 'বান্দরবান', code: 'BAN' },
      { name: 'Brahmanbaria', nameBn: 'ব্রাহ্মণবাড়িয়া', code: 'BRA' },
      { name: 'Chandpur', nameBn: 'চাঁদপুর', code: 'CHA' },
      { name: 'Chattogram', nameBn: 'চট্টগ্রাম', code: 'CTG2' },
      { name: 'Cumilla', nameBn: 'কুমিল্লা', code: 'CUM' },
      { name: "Cox's Bazar", nameBn: "কক্সবাজার", code: 'COX' },
      { name: 'Feni', nameBn: 'ফেনী', code: 'FEN' },
      { name: 'Khagrachhari', nameBn: 'খাগড়াছড়ি', code: 'KHA' },
      { name: 'Lakshmipur', nameBn: 'লক্ষ্মীপুর', code: 'LAK' },
      { name: 'Noakhali', nameBn: 'নোয়াখালী', code: 'NOA' },
      { name: 'Rangamati', nameBn: 'রাঙ্গামাটি', code: 'RAN2' },
    ];
    for (const dist of ctgDists) {
      await District.create({ divisionId: ctgDivId, name: dist.name, nameBn: dist.nameBn, code: dist.code, isActive: true, sortOrder: 0 });
      console.log('  Created district:', dist.name);
    }

    // Khulna
    const khulnaDivId = divMap.get('Khulna');
    const khulnaDists = [
      { name: 'Bagerhat', nameBn: 'বাগেরহাট', code: 'BAG' },
      { name: 'Chuadanga', nameBn: 'চুয়াডাঙ্গা', code: 'CHU' },
      { name: 'Jashore', nameBn: 'যশোর', code: 'JAS' },
      { name: 'Jhenaidah', nameBn: 'ঝিনাইদহ', code: 'JHE' },
      { name: 'Khulna', nameBn: 'খুলনা', code: 'KHL2' },
      { name: 'Kushtia', nameBn: 'কুষ্টিয়া', code: 'KUS' },
      { name: 'Magura', nameBn: 'মাগুরা', code: 'MAG' },
      { name: 'Meherpur', nameBn: 'মেহেরপুর', code: 'MEH' },
      { name: 'Narail', nameBn: 'নড়াইল', code: 'NAR3' },
      { name: 'Satkhira', nameBn: 'সাতক্ষীরা', code: 'SAT' },
    ];
    for (const dist of khulnaDists) {
      await District.create({ divisionId: khulnaDivId, name: dist.name, nameBn: dist.nameBn, code: dist.code, isActive: true, sortOrder: 0 });
      console.log('  Created district:', dist.name);
    }

    // Rajshahi
    const rajDivId = divMap.get('Rajshahi');
    const rajDists = [
      { name: 'Bogura', nameBn: 'বগুড়া', code: 'BOG' },
      { name: 'Joypurhat', nameBn: 'জয়পুরহাট', code: 'JOY' },
      { name: 'Naogaon', nameBn: 'নওগাঁ', code: 'NAO' },
      { name: 'Natore', nameBn: 'নাটোর', code: 'NAT' },
      { name: 'Chapainawabganj', nameBn: 'চাঁপাইনবাবগঞ্জ', code: 'CHA2' },
      { name: 'Pabna', nameBn: 'পাবনা', code: 'PAB' },
      { name: 'Rajshahi', nameBn: 'রাজশাহী', code: 'RAJ3' },
      { name: 'Sirajganj', nameBn: 'সিরাজগঞ্জ', code: 'SIR' },
    ];
    for (const dist of rajDists) {
      await District.create({ divisionId: rajDivId, name: dist.name, nameBn: dist.nameBn, code: dist.code, isActive: true, sortOrder: 0 });
      console.log('  Created district:', dist.name);
    }

    // Rangpur
    const ranDivId = divMap.get('Rangpur');
    const ranDists = [
      { name: 'Dinajpur', nameBn: 'দিনাজপুর', code: 'DIN' },
      { name: 'Gaibandha', nameBn: 'গাইবান্ধা', code: 'GAI' },
      { name: 'Kurigram', nameBn: 'কুড়িগ্রাম', code: 'KUR' },
      { name: 'Lalmonirhat', nameBn: 'লালমনিরহাট', code: 'LAL' },
      { name: 'Nilphamari', nameBn: 'নীলফামারী', code: 'NIL' },
      { name: 'Panchagarh', nameBn: 'পঞ্চগড়', code: 'PAN' },
      { name: 'Rangpur', nameBn: 'রংপুর', code: 'RAN3' },
      { name: 'Thakurgaon', nameBn: 'ঠাকুরগাঁও', code: 'THA' },
    ];
    for (const dist of ranDists) {
      await District.create({ divisionId: ranDivId, name: dist.name, nameBn: dist.nameBn, code: dist.code, isActive: true, sortOrder: 0 });
      console.log('  Created district:', dist.name);
    }

    // Sylhet
    const sylDivId = divMap.get('Sylhet');
    const sylDists = [
      { name: 'Habiganj', nameBn: 'হবিগঞ্জ', code: 'HAB' },
      { name: 'Moulvibazar', nameBn: 'মৌলভীবাজার', code: 'MOU' },
      { name: 'Sunamganj', nameBn: 'সুনামগঞ্জ', code: 'SUN' },
      { name: 'Sylhet', nameBn: 'সিলেট', code: 'SYL2' },
    ];
    for (const dist of sylDists) {
      await District.create({ divisionId: sylDivId, name: dist.name, nameBn: dist.nameBn, code: dist.code, isActive: true, sortOrder: 0 });
      console.log('  Created district:', dist.name);
    }

    // Mymensingh
    const mymDivId = divMap.get('Mymensingh');
    const mymDists = [
      { name: 'Jamalpur', nameBn: 'জামালপুর', code: 'JAM' },
      { name: 'Mymensingh', nameBn: 'ময়মনসিংহ', code: 'MYM2' },
      { name: 'Netrokona', nameBn: 'নেত্রকোণা', code: 'NET' },
      { name: 'Sherpur', nameBn: 'শেরপুর', code: 'SHE' },
    ];
    for (const dist of mymDists) {
      await District.create({ divisionId: mymDivId, name: dist.name, nameBn: dist.nameBn, code: dist.code, isActive: true, sortOrder: 0 });
      console.log('  Created district:', dist.name);
    }

    console.log('Seeding completed');
    await mongoose.disconnect();
  } catch (e) {
    console.error(e);
    process.exit(1);
  }
}

seed();
