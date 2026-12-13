import type { PlacesStateFile } from '@anvaddya/shared';

/**
 * SAMPLE places for the U6 screens (UX 1.1 §18.5), shaped like a KV state file. Codes below the
 * state level and PIN codes are SAMPLE values, not LGD: D2 replaces this file with the real
 * all-India data behind `/v1/places/*`. State codes are LGD's (UP 9, HR 6, MH 27).
 */
const v = (lgd: string, en: string, local: string, sub: string, pin: string | null) => [lgd, en, local, sub, pin] as [string, string, string, string, string | null];

export const SAMPLE_PLACES: PlacesStateFile[] = [
  {
    version: 'sample-1',
    state: { lgd: '9', name: { en: 'Uttar Pradesh', hi: 'उत्तर प्रदेश' }, code: 'UP' },
    districts: [
      { lgd: '9101', stateLgd: '9', name: { en: 'Ballia', hi: 'बलिया' }, hasMandi: true },
      { lgd: '9102', stateLgd: '9', name: { en: 'Ghazipur', hi: 'ग़ाज़ीपुर' }, hasMandi: true },
      { lgd: '9103', stateLgd: '9', name: { en: 'Mau', hi: 'मऊ' }, hasMandi: true },
      { lgd: '9104', stateLgd: '9', name: { en: 'Varanasi', hi: 'वाराणसी' }, hasMandi: true },
    ],
    subDistricts: [
      ['91011', '9101', 'Ballia', 'बलिया'],
      ['91012', '9101', 'Rasra', 'रसड़ा'],
      ['91013', '9101', 'Bansdih', 'बांसडीह'],
      ['91014', '9101', 'Sikandarpur', 'सिकंदरपुर'],
    ],
    villages: {
      '9101': [
        v('9101001', 'Ballia', 'बलिया', '91011', '277001'),
        v('9101002', 'Haldi', 'हल्दी', '91011', '277001'),
        v('9101003', 'Rasra', 'रसड़ा', '91012', '221712'),
        v('9101004', 'Nagra', 'नगरा', '91012', '221711'),
        v('9101005', 'Belthara Road', 'बेल्थरा रोड', '91012', '221715'),
        v('9101006', 'Bansdih', 'बांसडीह', '91013', '277202'),
        v('9101007', 'Maniar', 'मनियर', '91013', '277207'),
        v('9101008', 'Reoti', 'रेवती', '91013', '277209'),
        v('9101009', 'Sikandarpur', 'सिकंदरपुर', '91014', '277303'),
        v('9101010', 'Bairia', 'बैरिया', '91011', '277201'),
      ],
      '9102': [v('9102001', 'Zamania', 'ज़मानिया', '91021', '232331'), v('9102002', 'Mohammadabad', 'मोहम्मदाबाद', '91021', '233227')],
      '9103': [v('9103001', 'Ghosi', 'घोसी', '91031', '275304')],
      '9104': [v('9104001', 'Pindra', 'पिंडरा', '91041', '221206')],
    },
  },
  {
    version: 'sample-1',
    state: { lgd: '6', name: { en: 'Haryana', hi: 'हरियाणा' }, code: 'HR' },
    districts: [
      { lgd: '6101', stateLgd: '6', name: { en: 'Karnal', hi: 'करनाल' }, hasMandi: true },
      { lgd: '6102', stateLgd: '6', name: { en: 'Panipat', hi: 'पानीपत' }, hasMandi: true },
    ],
    subDistricts: [
      ['61011', '6101', 'Karnal', 'करनाल'],
      ['61012', '6101', 'Gharaunda', 'घरौंडा'],
    ],
    villages: {
      '6101': [
        v('6101001', 'Karnal', 'करनाल', '61011', '132001'),
        v('6101002', 'Gharaunda', 'घरौंडा', '61012', '132114'),
        v('6101003', 'Assandh', 'असंध', '61011', '132039'),
        v('6101004', 'Indri', 'इंद्री', '61011', '132041'),
        v('6101005', 'Nilokheri', 'निलोखेड़ी', '61011', '132117'),
      ],
      '6102': [v('6102001', 'Samalkha', 'समालखा', '61021', '132101')],
    },
  },
  {
    version: 'sample-1',
    state: { lgd: '27', name: { en: 'Maharashtra', hi: 'महाराष्ट्र' }, local: 'महाराष्ट्र', code: 'MH' },
    districts: [{ lgd: '27101', stateLgd: '27', name: { en: 'Nagpur', hi: 'नागपुर' }, local: 'नागपूर', hasMandi: true }],
    subDistricts: [['271011', '27101', 'Nagpur Rural', 'नागपूर ग्रामीण']],
    villages: {
      '27101': [
        v('27101001', 'Kamptee', 'कामठी', '271011', '441001'),
        v('27101002', 'Hingna', 'हिंगणा', '271011', '441110'),
        v('27101003', 'Katol', 'काटोल', '271011', '441302'),
        v('27101004', 'Umred', 'उमरेड', '271011', '441203'),
      ],
    },
  },
];
