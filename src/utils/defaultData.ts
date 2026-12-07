import { AnudanType, DonorDetails, OrgDetails, TransactionDetails } from '../types/receipt';
import { SHREE_LOGO_IMAGE_DATA } from './logoImage';

// Official Sri Jagannath Sansad "images.jpg" user-uploaded image as base64 data URL
export const DEFAULT_JAGANNATH_LOGO = SHREE_LOGO_IMAGE_DATA;

export const DEFAULT_ORG_DETAILS: OrgDetails = {
  name: 'SRI JAGANNATH SANSAD',
  nameOdia: 'ଶ୍ରୀ ଜଗନ୍ନାଥ ସଂସଦ',
  address: 'GAROI ASHRAM, GAROI, KORUA, NAUGAONHAT, JAGATSINGHPUR, ODISHA, 754113',
  addressOdia: 'ଗାରୋଇ ଆଶ୍ରମ, ଗାରୋଇ, କୋରୁଅ, ନାଉଗାଁ ହାଟ, ଜଗତସିଂହପୁର, ଓଡ଼ିଶା, ୭୫୪୧୧୩',
  regNo: '20,151/115',
  panNo: 'AANAS6423R',
  phones: '୯୪୩୭୩୫୩୦୪୦ / ୯୭୭୭୮୮୭୪୫୯',
  phones_eng: '9437353040 / 9777887459',
  logoUrl: DEFAULT_JAGANNATH_LOGO,
  signatureUrl: '/sunil_sign.jpg',
  signatory: 'sunil'
};

export const ANUDAN_OPTIONS = [
  'ବଲ୍ଲଭ ଧୂପ',
  'ସକାଳ ଧୂପ',
  'ଦ୍ଵିପ୍ରହର ଧୂପ',
  'ପଣା ଧୂପ',
  'ଚାରିଧୁପ'
];

export const ANUDAN_TYPE_OPTIONS: { value: AnudanType; label: string }[] = [
  { value: 'ସାମୟିକ', label: 'ସାମୟିକ' },
  { value: 'ସ୍ଥାୟୀ', label: 'ସ୍ଥାୟୀ' }
];

export const ANUDAN_PRICE_CHART: Record<string, Record<AnudanType, number>> = {
  'ବଲ୍ଲଭ ଧୂପ': { 'ସାମୟିକ': 800, 'ସ୍ଥାୟୀ': 8000 },
  'ସକାଳ ଧୂପ': { 'ସାମୟିକ': 1000, 'ସ୍ଥାୟୀ': 10000 },
  'ଦ୍ଵିପ୍ରହର ଧୂପ': { 'ସାମୟିକ': 900, 'ସ୍ଥାୟୀ': 9000 },
  'ପଣା ଧୂପ': { 'ସାମୟିକ': 600, 'ସ୍ଥାୟୀ': 6000 },
  'ଚାରିଧୁପ': { 'ସାମୟିକ': 3100, 'ସ୍ଥାୟୀ': 31000 }
};

export const calculateAnudanAmount = (
  selectedAnudan: string[],
  anudanType?: AnudanType | ''
): number => {
  if (!anudanType || selectedAnudan.length === 0) return 0;
  return selectedAnudan.reduce(
    (sum, item) => sum + (ANUDAN_PRICE_CHART[item]?.[anudanType] ?? 0),
    0
  );
};

export const inferAnudanType = (
  selectedAnudan: string[],
  amount: number,
  explicitType?: AnudanType | ''
): AnudanType | '' => {
  if (explicitType === 'ସାମୟିକ' || explicitType === 'ସ୍ଥାୟୀ') {
    return explicitType;
  }
  if (!selectedAnudan || selectedAnudan.length === 0) {
    return '';
  }
  const samayikaTotal = calculateAnudanAmount(selectedAnudan, 'ସାମୟିକ');
  const stahiTotal = calculateAnudanAmount(selectedAnudan, 'ସ୍ଥାୟୀ');
  if (samayikaTotal === 0 && stahiTotal === 0) {
    return '';
  }
  if (amount <= 0) {
    return 'ସାମୟିକ';
  }
  return Math.abs(amount - stahiTotal) < Math.abs(amount - samayikaTotal)
    ? 'ସ୍ଥାୟୀ'
    : 'ସାମୟିକ';
};

export const DAAN_OPTIONS = [
  'ଆଶ୍ରମ ଚାନ୍ଦା',
  'ମହୋତ୍ସବ ଖର୍ଚ୍ଚ',
  'ହୁଣ୍ଡି',
  'ମନ୍ଦିର ମରାମତି',
  'ଜନମଙ୍ଗଳ ଓ ସମାଜସେବା',
  'ମୂଳ ପାଣ୍ଠି',
  'ଶ୍ରୀଜୀଉମାନଙ୍କ ଆଭୂଷଣ',
  'ଯାଗଯଜ୍ଞ ଓ ପର୍ବ ପର୍ବାଣୀ',
  'ବିବାହ',
  'ନିର୍ବନ୍ଧ',
  'ବ୍ରତୋପନୟନ',
  'ଅନ୍ୟାନ୍ୟ'
];

export const SAMPLE_DONOR: DonorDetails = {
  name: 'ସୁଶାନ୍ତ କୁମାର ମହାପାତ୍ର',
  relationType: 'ପିତା (Father)',
  relationName: 'ବସନ୍ତ କୁମାର ମହାପାତ୍ର',
  address: 'ପ୍ଲଟ ନଂ - ୪୫, ସହିଦ ନଗର, ଭୁବନେଶ୍ୱର, ଓଡ଼ିଶା - ୭୫୧୦୦୭',
  gotra: 'କାଶ୍ୟପ (Kashyapa)',
  idType: 'ପ୍ୟାନ୍',
  idNumber: 'ABCDE1234F',
  phone: '9861012345',
  email: 'sushant.mohapatra@example.com'
};

export const SAMPLE_TRANSACTION: TransactionDetails = {
  receiptNo: `SJS-${String(new Date().getMonth() + 1)}${String(new Date().getFullYear()).slice(-2)}/1`,
  date: new Date().toISOString().split('T')[0],
  amount: 2501,
  mode: 'ଅନଲାଇନ୍',
  txnId: 'UPI/428901928491/SBI',
  selectedAnudan: ['ଚାରିଧୁପ'],
  selectedDaan: ['ଆଶ୍ରମ ଚାନ୍ଦା'],
  anudanType: 'ସାମୟିକ',
  anudanPurpose: '',
  customSeva: '',
  sevaDate: 'କାର୍ତ୍ତିକ ପୂର୍ଣ୍ଣିମା (Kartika Purnima)',
  showUpiQr: false,
  signatory: 'sunil'
};
