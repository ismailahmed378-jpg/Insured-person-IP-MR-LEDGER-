export const DEFAULT_ESIC_BRANCH_OFFICE = 'D.R.MOHALLA MYSORE';

export const ESIC_BRANCH_OFFICES = [
  'D.R.MOHALLA MYSORE',
  'SUBHASH NAGAR, MYSORE',
  'DCBO- CHAMARAJANAGAR',
  'DCBO- KODAGU',
  'DCBO- CHIKKAMAGALURU',
] as const;

export const INJURY_TYPE_OPTIONS = [
  'No',
  'Road Accident',
  'Employment Injury',
  'Road Accident / Employment Injury',
  'Accidental Injury / Fall',
  'Medical Emergency (Non-Accident)',
] as const;

export interface DistrictHospitalGroup {
  district: string;
  hospitals: readonly string[];
}

export const PRIVATE_HOSPITALS_BY_DISTRICT: readonly DistrictHospitalGroup[] = [
  {
    district: 'Mysuru (Mysore) District',
    hospitals: [
      'JSS Hospital, Mahatma Gandhi Road, Mysuru',
      'Apollo BGS Hospitals, Kuvempunagar, Mysuru',
      'Manipal Hospital, Hebbal / Mandi Mohalla, Mysuru',
      'Narayana Multispeciality Hospital, Mysuru',
      'Bharath Hospital and Institute of Oncology, Hebbal, Mysuru',
      'Sri Jayadeva Institute of Cardiovascular Sciences & Research, Mysuru',
      'Gopala Gowda Shanthaveri Memorial Hospital, Nazarbad, Mysuru',
      'Vikram Hospital, Yadavagiri, Mysuru',
      'Bhanavi Hospital, Kuvempunagar, Mysuru',
      'Cauvery Heart & Multi-Speciality Hospital, Mysuru',
      'Kamakshi Hospital, Mysuru',
      'Sigma Hospital, Mysuru',
      'Brindavan Hospital, Mysuru',
      'Basappa Memorial Hospital, Mysuru',
      'Holdsworth Memorial (Mission) Hospital, Mysuru',
      'Sushrutha Hospital, Mysuru',
    ],
  },
  {
    district: 'Mandya District',
    hospitals: [
      'Adichunchanagiri Hospital and Research Centre, B.G. Nagara, Nagamangala',
      'Apollo BGS Hospital, M.C. Road, Mandya',
      'Manipal Hospital, Modur, Mandya',
      'Aster G. Madegowda Hospital, Bharathinagar (K.M. Doddi), Maddur',
      'DRM Multispeciality Hospital, Gandhinagar, Mandya',
      'Surabhi Hospital and Intensive Care Centre, Ashok Nagar, Mandya',
      'Akriti Hospital, Ashok Nagar, Mandya',
      'Spandana Hospital, Ashok Nagar, Mandya',
      'Archana Hospital, Mandya',
    ],
  },
  {
    district: 'Chamarajanagar District',
    hospitals: [
      'JSS Hospital, B.R. Road, Chamarajanagar',
      'Holy Cross Hospital, Kamagere, Kollegal',
      'Basavarajendra Hospital, Nanjangud Main Road, Chamarajanagar',
      'CurePlus Dharani Hospital, Santhemarahalli, Yelandur',
      'CurePlus Hospital, Terakanambi, Gundlupet',
      'Mudduveerappa Memorial Hospital, Chamarajanagar',
      'BMS Hospital, Kollegal',
      'Nanjappa Eye Hospital, Kollegal',
    ],
  },
];

export const ALL_LISTED_PRIVATE_HOSPITALS: readonly string[] =
  PRIVATE_HOSPITALS_BY_DISTRICT.flatMap((g) => g.hospitals);
