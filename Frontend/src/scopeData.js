export const FLABS_DEPTS = [
  'MCA & MCA Gen AI',
  'BCA & BCA Gen AI',
  'Data Science',
  'Computer Science',
  'Computer Science (Batch II)',
  'Cyber Security',
  'AI & ML',
  'Mathematics',
  'Biotechnology & Psychology',
  'Commerce General (Batch I)',
  'Commerce General & CS (Batch II)',
  'Commerce A & F',
  'Commerce PA & ISM',
  'Fashion Designing',
  'Visual Communication',
  'LCS',
];

export const ENT_DEPTS = [
  'CSE', 'AIML & AI', 'BDA&CC', 'IOT&CSBS', 'CSE-CS', 'CSE-GT',
  'MECH', 'IT', 'ECE', 'EEE', 'PHY', 'CIVIL', 'BME', 'CHEM', 'EFL', 'MATHS', 'BIOTECH',
];

export const MGMT_DEPTS = ['BBA', 'MBA'];

export const SCOPE_TREE = {
  id: 'root_all_colleges',
  label: 'ALL CAMPUSES',
  type: 'root',
  children: [
    {
      id: 'campus_ramapuram',
      label: 'SRM Ramapuram',
      type: 'campus',
      children: [
        {
          id: 'college_srmist',
          label: 'SRM Institute of Science and Technology',
          type: 'college',
          children: [
            {
              id: 'group_flabs',
              key: 'FLABS',
              label: 'FLABS',
              type: 'group',
              children: FLABS_DEPTS.map((d) => ({ id: `flabs_${d}`, label: d, type: 'dept', groupKey: 'FLABS' })),
            },
            {
              id: 'group_ent',
              key: 'E&T',
              label: 'E&T',
              type: 'group',
              children: ENT_DEPTS.map((d) => ({ id: `ent_${d}`, label: d, type: 'dept', groupKey: 'E&T' })),
            },
            {
              id: 'group_management',
              key: 'Management',
              label: 'Management',
              type: 'group',
              children: MGMT_DEPTS.map((d) => ({ id: `mgmt_${d}`, label: d, type: 'dept', groupKey: 'Management' })),
            },
            {
              id: 'group_sead',
              key: 'B.Arch',
              label: 'SEAD (B.Arch)',
              type: 'group',
              children: [{ id: 'sead_arch', label: 'Architecture', type: 'dept', groupKey: 'B.Arch' }],
            },
          ],
        },
        { id: 'college_dental', label: 'SRM Dental College', type: 'college', children: [] },
        { id: 'college_eec', label: 'Easwari Engineering College', type: 'college', children: [] },
      ],
    },
    { id: 'campus_trichy', label: 'SRM Trichy', type: 'campus', children: [] },
  ],
};

export function getDeptOrderIndex(groupKey, deptName) {
  const list = groupKey === 'E&T' ? ENT_DEPTS : groupKey === 'Management' ? MGMT_DEPTS : FLABS_DEPTS;
  const d = (deptName || '').toLowerCase().trim();
  const idx = list.findIndex((x) => x.toLowerCase() === d || d.includes(x.toLowerCase()));
  return idx === -1 ? 999 : idx;
}
