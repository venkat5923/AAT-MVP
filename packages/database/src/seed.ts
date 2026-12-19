import { DatabaseClient, getDatabase } from './db';
import { runMigrations } from './schema';
import { logger } from '@aat/observability';
import { config } from '@aat/config';
import crypto from 'crypto';

export const AP_DISTRICTS = [
  'Alluri Sitharama Raju',
  'Anakapalli',
  'Ananthapuramu',
  'Annamayya',
  'Bapatla',
  'Chittoor',
  'Dr. B.R. Ambedkar Konaseema',
  'East Godavari',
  'Eluru',
  'Guntur',
  'Kakinada',
  'Krishna',
  'Kurnool',
  'Nandyal',
  'NTR',
  'Palnadu',
  'Parvathipuram Manyam',
  'Prakasam',
  'Sri Potti Sriramulu Nellore',
  'Sri Sathya Sai',
  'Srikakulam',
  'Tirupati',
  'Visakhapatnam',
  'Vizianagaram',
  'West Godavari',
  'YSR Kadapa',
];

export const TG_DISTRICTS = [
  'Adilabad',
  'Bhadradri Kothagudem',
  'Hanamkonda',
  'Hyderabad',
  'Jagtial',
  'Jangaon',
  'Jayashankar Bhupalpally',
  'Jogulamba Gadwal',
  'Kamareddy',
  'Karimnagar',
  'Khammam',
  'Kumuram Bheem Asifabad',
  'Mahabubabad',
  'Mahabubnagar',
  'Mancherial',
  'Medak',
  'Medchal-Malkajgiri',
  'Mulugu',
  'Nagarkurnool',
  'Nalgonda',
  'Narayanpet',
  'Nirmal',
  'Nizamabad',
  'Peddapalli',
  'Rajanna Sircilla',
  'Ranga Reddy',
  'Sangareddy',
  'Siddipet',
  'Suryapet',
  'Vikarabad',
  'Wanaparthy',
  'Warangal',
  'Yadadri Bhuvanagiri',
  'GHMC Central',
  'Secunderabad',
];

function hashOtp(otp: string): string {
  return crypto.createHmac('sha256', config.auth.jwtSecret).update(otp).digest('hex');
}

function encryptOtp(otp: string): string {
  const key = crypto.createHash('sha256').update(config.auth.jwtSecret).digest();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const enc = Buffer.concat([cipher.update(otp, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${tag.toString('hex')}:${enc.toString('hex')}`;
}

export async function seedDatabase(db: DatabaseClient): Promise<void> {
  logger.info('Starting idempotent seed process...');

  // 1. Roles
  const roles = [
    { id: 'role-farmer', name: 'farmer', description: 'Farmer requesting agricultural services' },
    { id: 'role-provider', name: 'provider', description: 'Equipment owner offering agricultural services' },
    { id: 'role-staff', name: 'staff', description: 'Akanksha operations reviewer' },
    { id: 'role-admin', name: 'admin', description: 'System administrator' },
  ];
  for (const role of roles) {
    await db.execute(
      `INSERT INTO roles (id, name, description) VALUES (?, ?, ?) ON CONFLICT (id) DO NOTHING`,
      [role.id, role.name, role.description]
    );
  }

  // 2. Reference Districts (26 AP + 35 TG zones = 61)
  let districtCounter = 1;
  const districtMap: Record<string, string> = {};
  for (const name of AP_DISTRICTS) {
    const code = `AP-${String(districtCounter).padStart(3, '0')}`;
    const id = `dist-ap-${districtCounter}`;
    await db.execute(
      `INSERT INTO districts (id, state, district_name, district_code) VALUES (?, ?, ?, ?) ON CONFLICT (id) DO NOTHING`,
      [id, 'Andhra Pradesh', name, code]
    );
    districtMap[name] = id;
    districtCounter++;
  }
  for (const name of TG_DISTRICTS) {
    const code = `TG-${String(districtCounter).padStart(3, '0')}`;
    const id = `dist-tg-${districtCounter}`;
    await db.execute(
      `INSERT INTO districts (id, state, district_name, district_code) VALUES (?, ?, ?, ?) ON CONFLICT (id) DO NOTHING`,
      [id, 'Telangana', name, code]
    );
    districtMap[name] = id;
    districtCounter++;
  }
  logger.info(`Ensured ${districtCounter - 1} reference districts across AP & Telangana.`);

  // 3. Core Services
  const coreServices = [
    { id: 'srv-tractor', code: 'TRACTOR', name: 'Tractor Mechanization Services', desc: 'Plowing, harrowing, tilling, rotavating and land preparation' },
    { id: 'srv-drone', code: 'DRONE', name: 'Agri Drone Services', desc: 'Precision spraying, NDVI crop health analysis, mapping and scouting' },
    { id: 'srv-machine', code: 'MACHINE', name: 'Heavy Farm Machinery', desc: 'Combine harvesters, threshers, seed drills, JCB and balers' },
    { id: 'srv-drip', code: 'DRIP', name: 'Drip Irrigation Solutions', desc: 'Micro-irrigation systems, field surveys and subsidy support' },
  ];
  for (const s of coreServices) {
    await db.execute(
      `INSERT INTO services (id, code, name, description, is_active) VALUES (?, ?, ?, ?, 1) ON CONFLICT (id) DO NOTHING`,
      [s.id, s.code, s.name, s.desc]
    );
  }

  // Service fields for Tractor
  const fields = [
    {
      id: 'field-implement',
      name: 'implementRequired',
      label: 'Implement Required',
      type: 'select',
      options: JSON.stringify(['Rotavator', 'MB Plough', 'Disc Harrow', 'Cultivator', 'Laser Leveler']),
      order: 1,
    },
    {
      id: 'field-soil',
      name: 'soilCondition',
      label: 'Soil / Field Condition',
      type: 'select',
      options: JSON.stringify(['Dry Loam', 'Wet Clay / Paddy', 'Sandy / Red Soil', 'Hard Crusted / Rocky']),
      order: 2,
    },
    {
      id: 'field-road',
      name: 'accessRoadCondition',
      label: 'Field Access Road',
      type: 'select',
      options: JSON.stringify(['Paved / Concrete Road', 'Broad Bund Trail', 'Mud / Narrow Approach']),
      order: 3,
    },
  ];
  for (const f of fields) {
    await db.execute(
      `INSERT INTO service_fields (id, service_id, field_name, field_label, field_type, is_required, options_json, display_order)
       VALUES (?, 'srv-tractor', ?, ?, ?, 1, ?, ?) ON CONFLICT (id) DO NOTHING`,
      [f.id, f.name, f.label, f.type, f.options, f.order]
    );
  }

  for (const distId of Object.values(districtMap)) {
    await db.execute(
      `INSERT INTO service_area_status (id, district_id, service_id, status) VALUES (?, ?, 'srv-tractor', 'BOOKABLE') ON CONFLICT (district_id, service_id) DO NOTHING`,
      [`area-${distId}`, distId]
    );
  }

  // 4. Crops
  const crops = [
    ['paddy', 'Paddy / Rice', 'వరిధాన్యం', 'Kharif & Rabi', 'ఖరీఫ్ & రబీ', 'wheat', 1],
    ['maize', 'Maize / Corn', 'మొక్కజొన్న', 'Kharif', 'ఖరీఫ్', 'corn', 2],
    ['cotton', 'Cotton', 'పత్తి', 'Kharif', 'ఖరీఫ్', 'cloud', 3],
    ['chilli', 'Chilli', 'మిర్చి', 'Annual', 'వార్షిక', 'flame', 4],
    ['groundnut', 'Groundnut', 'వేరుశనగ', 'Rabi', 'రబీ', 'sprout', 5],
    ['soybean', 'Soybean', 'సోయాబీన్', 'Kharif', 'ఖరీఫ్', 'leaf', 6],
    ['bengal_gram', 'Bengal Gram', 'శనగ', 'Rabi', 'రబీ', 'seed', 7],
    ['black_gram', 'Black Gram', 'మినుము', 'Rabi', 'రబీ', 'seed', 8],
  ];
  for (const [id, name, nameTe, season, seasonTe, icon, order] of crops) {
    await db.execute(
      `INSERT INTO crops (id, name, name_te, season, season_te, icon, is_active, display_order)
       VALUES (?, ?, ?, ?, ?, ?, 1, ?) ON CONFLICT (id) DO NOTHING`,
      [id, name, nameTe, season, seasonTe, icon, order]
    );
  }

  // 5. Equipment Catalog (Tractors, Machines, Drone Services, Multi-step Add-on Services)
  const equipmentRows: Array<[string, string, string, string, string, string, string, string, string | null, string | null, number, number, string, string, number, number, string | null, string, number]> = [
    // Tractors
    ['trac-1', 'tractor', 'Mahindra 575 DI', 'మహీంద్రా 575 DI', 'Operator Included', 'ఆపరేటర్‌తో', 'Heavy duty 45 HP tractor ideal for paddy puddling & dry tilling.', 'వరి మరియు పొడి దుక్కులకు ఉత్తమమైన 45 HP ట్రాక్టర్.', '45 HP', 'Rotavator & MB Plough', 1, 1200, 'hour', 'గంట', 4.8, 142, 'Most Popular', 'tractor', 1],
    ['trac-2', 'tractor', 'Swaraj 744 FE', 'స్వరాజ్ 744 FE', 'Operator Included', 'ఆపరేటర్‌తో', 'High torque tractor suitable for deep ploughing.', 'లోతైన దుక్కికి అనువైన అధిక టార్క్ ట్రాక్టర్.', '48 HP', 'Heavy Cultivator', 1, 1300, 'hour', 'గంట', 4.9, 98, 'High Torque', 'tractor', 2],
    ['trac-3', 'tractor', 'John Deere 5050 D', 'జాన్ డీర్ 5050 D', 'Packages', 'ప్యాకేజీలు', 'Precision heavy-duty tractor with laser land leveller.', 'లేజర్ ల్యాండ్ లెవలర్‌తో కూడిన 50 HP ట్రాక్టర్.', '50 HP', 'Laser Land Leveller', 1, 1500, 'hour', 'గంట', 4.9, 164, 'Precision Heavy Duty', 'tractor', 3],
    ['trac-4', 'tractor', 'Sonalika 745 DI', 'సోనాలికా 745 DI', 'Implements', 'పరికరాలు', 'Fuel efficient tractor paired with disc harrow & tiller.', 'డిస్క్ హారో & టిల్లర్‌తో ఇంధన ఆదా ట్రాక్టర్.', '50 HP', 'Disc Harrow & Tiller', 1, 1200, 'hour', 'గంట', 4.7, 87, 'Fuel Efficient', 'tractor', 4],
    ['trac-5', 'tractor', 'New Holland 3630 TX', 'న్యూ హాలండ్ 3630 TX', 'Packages', 'ప్యాకేజీలు', 'High-capacity subsoiler & heavy trolley combo.', 'సబ్‌సాయిలర్ & హెవీ ట్రాలీ కాంబో ప్యాకేజీ.', '55 HP', 'Subsoiler & Heavy Trolley', 1, 1600, 'hour', 'గంట', 4.9, 112, 'Heavy Duty', 'tractor', 5],
    // Machines
    ['mach-rotavator', 'machine', 'Rotavator (42-Blade)', 'రోటా వేటర్ (42 బ్లేడ్లు)', 'Tillage', 'దుక్కి పరికరాలు', 'Heavy duty, fine soil pulverization for wet & dry fields.', 'తడి & పొడి పొలాలకు మట్టిని సున్నితంగా చేసే రోటా వేటర్.', null, null, 1, 1200, 'hour', 'గంట', 4.8, 210, null, 'cog', 1],
    ['mach-harvester', 'machine', 'Multi-Crop Combine Harvester', 'మల్టీ క్రాప్ కంబైన్ హార్వెస్టర్', 'Harvesting', 'కోత యంత్రాలు', 'Includes grain tank, straw spreader, high throughput.', 'ధాన్యం ట్యాంక్ & గడ్డి స్ప్రెడర్‌తో కూడిన హార్వెస్టర్.', null, null, 1, 2500, 'hour', 'గంట', 4.9, 156, 'High Demand', 'wheat', 2],
    ['mach-thresher', 'machine', 'Multi-Speed Grain Thresher', 'మల్టీ స్పీడ్ గ్రెయిన్ థ్రెషర్', 'Processing', 'ప్రాసెసింగ్', 'Paddy, maize & pulse threshing with 99.2% grain separation.', 'వరి, మొక్కజొన్న, పప్పు ధాన్యాల నూర్పిడి యంత్రం.', null, null, 1, 1000, 'hour', 'గంట', 4.7, 94, null, 'factory', 3],
    ['mach-seed-drill', 'machine', 'Pneumatic Seed-Cum-Fertilizer Drill', 'న్యూమాటిక్ సీడ్ డ్రిల్', 'Planting', 'నాట్లు', 'Calibrated seed and DAP placement for uniform germination.', 'విత్తనాలు మరియు ఎరువులను సమానంగా వేసే డ్రిల్.', null, null, 1, 900, 'hour', 'గంట', 4.6, 72, null, 'sprout', 4],
    ['mach-jcb', 'machine', 'JCB Backhoe Loader (Land Shaper)', 'JCB ఎర్త్ మూవర్ (భూమి చదును)', 'Earth Moving', 'భూమి చదును', 'Field bund formation, trench excavation, farm road levelling.', 'పొలం గట్లు, కాల్వలు మరియు రోడ్ల చదునుకు JCB.', null, null, 1, 1800, 'hour', 'గంట', 4.9, 128, null, 'truck', 5],
    ['mach-baler', 'machine', 'Square Straw Baler', 'రౌండ్ / స్క్వేర్ స్ట్రా బేలర్', 'Processing', 'ప్రాసెసింగ్', 'Converts paddy straw into dense fodder bales, prevents residue burning.', 'వరి గడ్డిని కాల్చకుండా పశుగ్రాస కట్టలుగా మార్చే బేలర్.', null, null, 1, 1100, 'hour', 'గంట', 4.8, 61, null, 'package', 6],
    // Drone Services
    ['drone-spray', 'drone', 'Crop Spraying (Pesticides / Nutrients)', 'డ్రోన్ స్ప్రేయింగ్ (పురుగు మందులు / ఎరువులు)', 'Spraying', 'స్ప్రేయింగ్', 'Ultra-low volume micron spray covering 1 acre in 6 minutes with zero crop damage.', 'ఎకరాకు 6 నిమిషాల్లో సమానమైన స్ప్రే, మందుల ఆదా & అధిక దిగుబడి.', null, null, 1, 350, 'acre', 'ఎకరం', 4.9, 320, 'Most Booked', 'plane', 1],
    ['drone-mapping', 'drone', 'Mapping & Topography Survey', 'మ్యాపింగ్ & సర్వే', 'Survey', 'సర్వే', 'High-res orthomosaic 3D field elevation map for contour canal planning.', 'ఖచ్చితమైన సరిహద్దులు, కాల్వలు & భూమి ఎత్తుపల్లాలు 3D మ్యాపింగ్.', null, null, 1, 250, 'acre', 'ఎకరం', 4.8, 84, null, 'map', 2],
    ['drone-health', 'drone', 'Multispectral Crop Health Analysis (NDVI)', 'పంట ఆరోగ్య విశ్లేషణ (NDVI)', 'Analytics', 'విశ్లేషణ', 'Detect pest infestation, nitrogen deficiency, and moisture stress 7 days early.', 'చీడపీడలు, నత్రజని లోపం & నీటి ఎద్దడిని ముందుగానే గుర్తించండి.', null, null, 1, 300, 'acre', 'ఎకరం', 4.8, 67, null, 'microscope', 3],
    ['drone-plantation', 'drone', 'Plantation & Orchard Monitoring', 'తోటల పర్యవేక్షణ', 'Orchard', 'తోటలు', 'Canopy inspection and tree count for Mango, Citrus, Guava, and Oil Palm.', 'మామిడి, నిమ్మ, ఆయిల్ పామ్ తోటల చెట్ల లెక్కింపు మరియు వ్యాధి నిర్ధారణ.', null, null, 1, 400, 'acre', 'ఎకరం', 4.7, 52, null, 'trees', 4],
    ['drone-scouting', 'drone', 'Live Field Scouting', 'లైవ్ ఫీల్డ్ స్కౌటింగ్', 'Scouting', 'స్కౌటింగ్', 'Real-time 4K video feed streaming directly to your mobile phone.', 'మీ మొబైల్ ఫోన్‌లో మీ పొలం 4K లైవ్ వీడియోను ప్రత్యక్షంగా చూడండి.', null, null, 1, 200, 'acre', 'ఎకరం', 4.8, 91, null, 'video', 5],
    ['drone-custom', 'drone', 'Custom Agri-Aviation Solutions', 'ప్రత్యేక డ్రోన్ సేవలు', 'Custom', 'ప్రత్యేక సేవలు', 'Granular fertilizer broadcasting and seed pellet dropping.', 'యూరియా గుళికలు మరియు విత్తన బంతులు చల్లే ప్రత్యేక సేవలు.', null, null, 1, 450, 'acre', 'ఎకరం', 4.9, 43, null, 'settings', 6],
    // Multi-step Booking Flow Add-on Services
    ['addon-plowing', 'addon', 'Tractor Plowing', 'ట్రాక్టర్ దుక్కి', 'Land Prep', 'భూమి తయారీ', 'Primary deep ploughing with operator.', 'ఆపరేటర్‌తో ప్రాథమిక లోతైన దుక్కి.', null, 'MB Plough', 1, 1200, 'acre', 'ఎకరం', 4.8, 412, 'Popular', 'tractor', 1],
    ['addon-rotavator', 'addon', 'Rotavator Tillage', 'రోటా వేటర్', 'Land Prep', 'భూమి తయారీ', '42-blade soil pulverization.', '42-బ్లేడ్ మట్టి చదును దుక్కి.', null, 'Rotavator', 1, 1500, 'acre', 'ఎకరం', 4.9, 326, 'Popular', 'cog', 2],
    ['addon-sowing', 'addon', 'Precision Seed Sowing', 'విత్తనాలు నాటడం', 'Planting', 'నాట్లు', 'Calibrated line sowing.', 'ఖచ్చితమైన వరుస నాట్లు.', null, 'Seed Drill', 1, 800, 'acre', 'ఎకరం', 4.7, 198, null, 'sprout', 3],
    ['addon-drone-spray', 'addon', 'Drone Spraying', 'డ్రోన్ స్ప్రేయింగ్', 'Protection', 'పంట రక్షణ', 'Ultra-low volume aerial spraying.', 'తక్కువ మందుతో డ్రోన్ పిచికారీ.', null, 'Agras T40', 1, 350, 'acre', 'ఎకరం', 4.9, 514, 'Popular', 'plane', 4],
    ['addon-harvester', 'addon', 'Crop Harvesting', 'పంట కోత (హార్వెస్టర్)', 'Harvesting', 'కోత', 'Combine harvester with grain tank.', 'ధాన్యం ట్యాంక్‌తో కంబైన్ హార్వెస్టర్.', null, 'Combine', 1, 2500, 'acre', 'ఎకరం', 4.9, 275, null, 'wheat', 5],
  ];
  for (const row of equipmentRows) {
    await db.execute(
      `INSERT INTO equipment_catalog
        (id, equipment_type, name, name_te, category, category_te, description, description_te, hp, implement, with_operator, rate, unit_label, unit_label_te, rating, trips_completed, tag, icon, is_active, display_order)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
       ON CONFLICT (id) DO NOTHING`,
      row
    );
  }

  // 6. Store Products (Drip Irrigation + Pipes & Fittings + Agri Store)
  const productRows: Array<[string, string, string, string, string, string, number, string, string, number, string, string, number, string, number]> = [
    // Drip Irrigation
    ['drip-lat', 'drip', 'Inline Drip Laterals (16mm, Class 2)', 'ఇన్‌లైన్ డ్రిప్ లేటరల్స్ (16mm)', 'Drip Systems', 'డ్రిప్ సిస్టమ్స్', 12.5, 'meter', 'మీటర్', 4.8, 'UV stabilized, anti-clogging cylindrical drippers spaced at 40cm.', '40 సెం.మీ దూరంలో యాంటీ-క్లాగ్ డ్రిప్పర్లతో UV రక్షిత పైపులు.', 1, 'droplets', 1],
    ['drip-filter', 'drip', 'Automatic Gravel Sand Filter (25 m³/hr)', 'సాండ్ ఫిల్టర్ (గ్రావెల్)', 'Filters', 'ఫిల్టర్లు', 18500, 'unit', 'సెట్', 4.9, 'Heavy duty epoxy-coated tank removes organic silt & algae from borewell/canal water.', 'బోరు/కాల్వ నీటిలోని ఇసుక మరియు నాచును తొలగించే ఫిల్టర్.', 1, 'filter', 2],
    ['drip-venturi', 'drip', 'Venturi Fertilizer Injector (2 inch)', 'వెంచురి ఫెర్టిలైజర్ ఇంజెక్టర్ (2")', 'Fertilizer Injectors', 'ఫెర్టిలైజర్ ఇంజెక్టర్లు', 2450, 'piece', 'పీస్', 4.7, 'Precision suction valve for uniform fertigation without electric booster pump.', 'అదనపు మోటార్ లేకుండా ఎరువులు పంపించే ఇంజెక్టర్.', 1, 'flask', 3],
    ['drip-screen', 'drip', 'Disc / Screen Secondary Filter (2 inch)', 'డిస్క్ ఫిల్టర్ (2 అంగుళాలు)', 'Filters', 'ఫిల్టర్లు', 3200, 'piece', 'పీస్', 4.8, '120 mesh stainless filter rings prevent micro-orifice clogging.', '120 మెష్ స్టెయిన్‌లెస్ రింగ్‌లతో కూడిన సెకండరీ ఫిల్టర్.', 1, 'filter', 4],
    ['drip-controller', 'drip', 'Smart GSM Automation Controller', 'స్మార్ట్ మొబైల్ మోటార్ కంట్రోలర్', 'Controllers', 'కంట్రోలర్లు', 14800, 'set', 'సెట్', 4.9, 'Control 3-phase submersible pump & solenoid valves via SMS/Missed Call.', 'SMS / మిస్డ్ కాల్ ద్వారా మోటార్ & వాల్వ్‌ల నియంత్రణ.', 1, 'cpu', 5],
    ['drip-valve', 'drip', 'Quick-Release Flushing Ball Valves (63mm)', 'ఫ్లషింగ్ బాల్ వాల్వ్స్ (63mm)', 'Valves', 'వాల్వ్స్', 450, 'piece', 'పీస్', 4.6, 'Corrosion resistant virgin polymer ball valve for submain flushing.', 'సబ్‌మెయిన్ ఫ్లషింగ్ కోసం మన్నికైన పాలిమర్ బాల్ వాల్వ్.', 1, 'wrench', 6],
    // Added Pipes & Fittings (previously empty category!)
    ['drip-pipe-pvc', 'drip', 'HDPE Submain Pipe (63mm, 4 kg/cm²)', 'HDPE సబ్‌మెయిన్ పైప్ (63mm)', 'Pipes & Fittings', 'పైపులు & ఫిట్టింగ్స్', 110, 'meter', 'మీటర్', 4.8, 'ISI certified high-density polyethylene pipe for main & submain distribution lines.', 'మెయిన్ & సబ్‌మెయిన్ నీటి సరఫరాకు ISI సర్టిఫైడ్ HDPE పైపు.', 1, 'cylinder', 7],
    ['drip-fit-elbow', 'drip', 'Lateral Joiner, Tee & Grommet Kit (50 pcs)', 'లేటరల్ జాయినర్ & గ్రోమెట్ కిట్ (50 పీసులు)', 'Pipes & Fittings', 'పైపులు & ఫిట్టింగ్స్', 380, 'kit', 'కిట్', 4.7, 'Leak-proof 16mm connectors, take-offs, end caps and rubber grommets.', 'లీక్-ప్రూఫ్ 16mm కనెక్టర్లు, ఎండ్ క్యాప్స్ మరియు రబ్బర్ గ్రోమెట్లు.', 1, 'wrench', 8],
    // Agri Store
    ['store-seed-paddy', 'agri', 'Hybrid Paddy Seed (27P57 High Yield)', 'హైబ్రిడ్ వరి విత్తనాలు (27P57)', 'Seeds', 'విత్తనాలు', 850, '5 kg bag', '5 కిలోల బ్యాగ్', 4.9, 'Fine grain, blast resistant, 130-135 days maturity with 32-35 quintals/acre yield potential.', 'బ్లాస్ట్ తెగులు నిరోధకత మరియు ఎకరాకు 32-35 క్వింటాళ్ల దిగుబడి.', 0, 'wheat', 1],
    ['store-fert-dap', 'agri', 'DAP Fertilizer (Di-Ammonium Phosphate 18:46:0)', 'డి.ఎ.పి ఎరువు (50 కిలోలు)', 'Fertilizers', 'ఎరువులు', 1350, '50 kg bag', '50 కిలోల బ్యాగ్', 4.8, 'Subsidized pure basal fertilizer for root elongation and rapid early crop vigor.', 'వేర్ల బలం మరియు ప్రారంభ పంట ఎదుగుదలకు స్వచ్ఛమైన ఎరువు.', 1, 'package', 2],
    ['store-pest-bio', 'agri', 'Bio-Neem Organic Insecticide (10,000 PPM)', 'బయో నీమ్ ఆర్గానిక్ కీటకనాశిని', 'Pesticides', 'పురుగు మందులు', 320, '1 Litre', '1 లీటర్ బాటిల్', 4.7, 'Broad-spectrum organic protection against sucking pests, aphids, thrips, and mites.', 'రసం పీల్చే పురుగులు, తామర పురుగులపై సేంద్రీయ రక్షణ.', 0, 'flask', 3],
    ['store-fert-urea', 'agri', 'Neem Coated Urea (Prilled 46% N)', 'వేప పూత యూరియా (45 కిలోలు)', 'Fertilizers', 'ఎరువులు', 267, '45 kg bag', '45 కిలోల బ్యాగ్', 4.9, 'Government certified controlled release nitrogen fertilizer for top dressing.', 'నియంత్రిత నత్రజని విడుదల కోసం ప్రభుత్వ గుర్తింపు యూరియా.', 1, 'wheat', 4],
    ['store-micro-zinc', 'agri', 'Chelated Zinc EDTA (12% Zn Micronutrient)', 'జింక్ మైక్రో న్యూట్రియంట్ (EDTA 12%)', 'Micronutrients', 'మైక్రో న్యూట్రియంట్స్', 450, '500 g pack', '500 గ్రాముల ప్యాక్', 4.8, 'Prevents Khaira disease and yellowing in paddy and maize crops.', 'వరి మరియు మొక్కజొన్నలో ఆకు పసుపుబారడాన్ని నివారిస్తుంది.', 0, 'zap', 5],
    ['store-tool-sprayer', 'agri', 'Electric 12V 16L Battery Knapsack Sprayer', 'బ్యాటరీ స్ప్రేయర్ (16 లీటర్లు)', 'Tools', 'పనిముట్లు', 1850, 'piece', 'పీస్', 4.8, 'Double motor, telescopic stainless lance with 8 hours continuous charge backup.', 'డబుల్ మోటార్ మరియు 8 గంటల బ్యాటరీ బ్యాకప్ స్ప్రేయర్.', 0, 'battery', 6],
  ];
  for (const row of productRows) {
    await db.execute(
      `INSERT INTO store_products
        (id, store_type, name, name_te, category, category_te, price, unit, unit_te, rating, description, description_te, subsidy_eligible, icon, is_active, display_order)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
       ON CONFLICT (id) DO NOTHING`,
      row
    );
  }

  // 7. Coupons
  await db.execute(
    `INSERT INTO coupons (id, code, description, description_te, discount_type, discount_value, max_discount, min_order_amount, applies_to, is_active, expires_at)
     VALUES ('cpn-kisan20', 'KISAN20', '20% off (up to ₹500) on Drone Spraying & Store orders', 'డ్రోన్ స్ప్రేయింగ్ & స్టోర్ ఆర్డర్లపై 20% తగ్గింపు (గరిష్టం ₹500)', 'PERCENT', 20, 500, 300, 'ALL', 1, '2027-12-31T23:59:59Z')
     ON CONFLICT (id) DO NOTHING`
  );

  // 8. Farming Tips
  const tips = [
    ['tip-1', 'Paddy Stem Borer Control', 'వరిలో కాండం తొలిచే పురుగు నివారణ', 'Apply Chlorantraniliprole 0.4% G @ 4 kg/acre or spray Flubendiamide 39.35% SC @ 50 ml/acre during active tillering.', 'పిలకల దశలో క్లోరాంట్రానిలిప్రోల్ లేదా ఫ్లూబెండియమైడ్ 50 మి.లీ/ఎకరాకు పిచికారీ చేయండి.', 'Pest Control', 'bug', 1],
    ['tip-2', 'Drip Irrigation Water Saving', 'డ్రిప్ ఇరిగేషన్ ద్వారా నీటి పొదుపు', 'Operating laterals at 1.2 kg/cm² pressure ensures 95% distribution uniformity and saves 45% electricity.', '1.2 kg/cm² ప్రెషర్ నిర్వహించడం ద్వారా 45% విద్యుత్ & నీరు ఆదా అవుతాయి.', 'Irrigation', 'droplets', 2],
    ['tip-3', 'Cotton Pink Bollworm Monitoring', 'పత్తిలో గులాబీ రంగు పురుగు హెచ్చరిక', 'Install 8 pheromone traps per acre. If trap catches exceed 8 moths/day for 3 consecutive days, initiate drone spray.', 'ఎకరాకు 8 లింగాకర్షక బుట్టలు ఏర్పాటు చేసి క్రమం తప్పకుండా పరిశీలించండి.', 'Monitoring', 'cloud', 3],
  ];
  for (const t of tips) {
    await db.execute(
      `INSERT INTO farming_tips (id, title, title_te, summary, summary_te, category, icon, display_order)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (id) DO NOTHING`,
      t
    );
  }

  // 9. Deterministic Users
  const nelloreId = districtMap['Sri Potti Sriramulu Nellore'] || districtMap['Guntur'];

  const farmerUserId = 'usr-farmer-bhanu';
  await db.execute(`INSERT INTO users (id, phone, status) VALUES (?, ?, 'ACTIVE') ON CONFLICT (id) DO NOTHING`, [farmerUserId, '+919876543210']);
  await db.execute(`INSERT INTO user_roles (user_id, role_id) VALUES (?, 'role-farmer') ON CONFLICT (user_id, role_id) DO NOTHING`, [farmerUserId]);
  const farmerProfileId = 'prof-farmer-bhanu';
  await db.execute(
    `INSERT INTO farmer_profiles (id, user_id, full_name, preferred_language, district_id) VALUES (?, ?, ?, 'en', ?) ON CONFLICT (id) DO NOTHING`,
    [farmerProfileId, farmerUserId, 'Bhanu Kapa', nelloreId]
  );

  // Farmer farms
  await db.execute(
    `INSERT INTO farms (id, farmer_id, farm_name, district_id, address, latitude, longitude, survey_number, size_acres, soil_type)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (id) DO NOTHING`,
    ['farm-dundigam-paddy', farmerProfileId, 'Dundigam East Paddy Field', nelloreId, 'Dundigam Village, Nellore District', 14.4426, 79.9865, 'SY-142/B', 5.5, 'Wet Clay / Paddy']
  );
  await db.execute(
    `INSERT INTO farms (id, farmer_id, farm_name, district_id, address, latitude, longitude, survey_number, size_acres, soil_type)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (id) DO NOTHING`,
    ['farm-nellore-cotton', farmerProfileId, 'Nellore Chilli & Paddy Land', nelloreId, 'Dundigam Rural, Nellore District', 14.4500, 79.9900, 'SY-88/1', 8.0, 'Black Cotton Soil']
  );

  // Provider 1: Kapa Nani (Tractor)
  const p1UserId = 'usr-prov-kapa-nani';
  await db.execute(`INSERT INTO users (id, phone, status) VALUES (?, ?, 'ACTIVE') ON CONFLICT (id) DO NOTHING`, [p1UserId, '+919876543211']);
  await db.execute(`INSERT INTO user_roles (user_id, role_id) VALUES (?, 'role-provider') ON CONFLICT (user_id, role_id) DO NOTHING`, [p1UserId]);
  const p1ProfileId = 'prof-prov-kapa-nani';
  await db.execute(
    `INSERT INTO provider_profiles (id, user_id, business_name, contact_person, provider_type, is_verified, is_online, kyc_status, rating)
     VALUES (?, ?, ?, ?, 'tractor', 1, 1, 'VERIFIED', 4.9) ON CONFLICT (id) DO NOTHING`,
    [p1ProfileId, p1UserId, 'Kapa Nani Agri Mechanization', 'Kapa Nani']
  );
  await db.execute(
    `INSERT INTO provider_services (id, provider_id, service_id, base_latitude, base_longitude, service_radius_km, is_available, capacity, equipment_details)
     VALUES (?, ?, 'srv-tractor', 14.445, 79.988, 30.0, 1, 2, ?) ON CONFLICT (provider_id, service_id) DO NOTHING`,
    ['psrv-nani-tractor', p1ProfileId, 'Mahindra 575 DI (45 HP) with 42-blade Rotavator and MB Plough']
  );

  // Provider 2: Bhanu Naidu (Drone)
  const p2UserId = 'usr-prov-bhanu-naidu';
  await db.execute(`INSERT INTO users (id, phone, status) VALUES (?, ?, 'ACTIVE') ON CONFLICT (id) DO NOTHING`, [p2UserId, '+919876543212']);
  await db.execute(`INSERT INTO user_roles (user_id, role_id) VALUES (?, 'role-provider') ON CONFLICT (user_id, role_id) DO NOTHING`, [p2UserId]);
  const p2ProfileId = 'prof-prov-bhanu-naidu';
  await db.execute(
    `INSERT INTO provider_profiles (id, user_id, business_name, contact_person, provider_type, is_verified, is_online, kyc_status, rating)
     VALUES (?, ?, ?, ?, 'drone', 1, 1, 'VERIFIED', 4.8) ON CONFLICT (id) DO NOTHING`,
    [p2ProfileId, p2UserId, 'Bhanu Naidu Drone Agri Services', 'Bhanu Naidu']
  );
  await db.execute(
    `INSERT INTO provider_services (id, provider_id, service_id, base_latitude, base_longitude, service_radius_km, is_available, capacity, equipment_details)
     VALUES (?, ?, 'srv-tractor', 14.448, 79.982, 35.0, 1, 3, ?) ON CONFLICT (provider_id, service_id) DO NOTHING`,
    ['psrv-naidu-drone', p2ProfileId, 'DJI Agras T40 40L Precision Spraying Drone']
  );
  await db.execute(
    `INSERT INTO provider_services (id, provider_id, service_id, base_latitude, base_longitude, service_radius_km, is_available, capacity, equipment_details)
     VALUES (?, ?, 'srv-drone', 14.448, 79.982, 35.0, 1, 3, ?) ON CONFLICT (provider_id, service_id) DO NOTHING`,
    ['psrv-naidu-drone-srv', p2ProfileId, 'DJI Agras T40 40L Precision Spraying Drone']
  );

  // Staff (+919876543213) & Admin (+919876543214)
  await db.execute(`INSERT INTO users (id, phone, status) VALUES ('usr-staff-ops', '+919876543213', 'ACTIVE') ON CONFLICT (id) DO NOTHING`);
  await db.execute(`INSERT INTO user_roles (user_id, role_id) VALUES ('usr-staff-ops', 'role-staff') ON CONFLICT (user_id, role_id) DO NOTHING`);

  await db.execute(`INSERT INTO users (id, phone, status) VALUES ('usr-admin', '+919876543214', 'ACTIVE') ON CONFLICT (id) DO NOTHING`);
  await db.execute(`INSERT INTO user_roles (user_id, role_id) VALUES ('usr-admin', 'role-admin') ON CONFLICT (user_id, role_id) DO NOTHING`);

  // 10. Seed Farmer Wallet & Initial Transactions
  await db.execute(
    `INSERT INTO wallet_accounts (id, user_id, balance, currency) VALUES ('wal-bhanu', ?, 2450, 'INR') ON CONFLICT (id) DO NOTHING`,
    [farmerUserId]
  );
  const txns: Array<[string, string, string, number, string, string, string]> = [
    ['TXN-9021', 'Drone Spraying Service', 'డ్రోన్ స్ప్రేయింగ్ సర్వీస్', 2500, 'debit', 'Booking', '2026-12-12T08:30:00Z'],
    ['TXN-9020', 'Tractor Booking Hold', 'ట్రాక్టర్ బుకింగ్ అడ్వాన్స్', 1200, 'debit', 'Booking', '2026-12-14T07:00:00Z'],
    ['TXN-9019', 'Wallet Top-up via UPI', 'UPI ద్వారా వాలెట్ రీఛార్జ్', 5000, 'credit', 'Deposit', '2026-12-10T10:15:00Z'],
    ['TXN-9018', 'Rotavator Machine Booking', 'రోటా వేటర్ మెషిన్ చెల్లింపు', 1000, 'debit', 'Booking', '2026-12-08T06:00:00Z'],
    ['TXN-9017', 'Kisan PM-Fasal Cashback Incentive', 'రైతు ప్రోత్సాహక కాష్‌బ్యాక్', 250, 'credit', 'Reward', '2026-12-05T12:00:00Z'],
  ];
  for (const [id, title, titleTe, amount, type, cat, createdAt] of txns) {
    await db.execute(
      `INSERT INTO wallet_transactions (id, wallet_id, title, title_te, amount, txn_type, category, created_at)
       VALUES (?, 'wal-bhanu', ?, ?, ?, ?, ?, ?) ON CONFLICT (id) DO NOTHING`,
      [id, title, titleTe, amount, type, cat, createdAt]
    );
  }

  // 11. Seed realistic bookings for Farmer & Provider
  const seedOtp = '123456';
  const seedOtpHash = hashOtp(seedOtp);
  const seedOtpEnc = encryptOtp(seedOtp);
  await db.execute(
    `INSERT INTO bookings (id, farmer_id, provider_id, booking_type, title, title_te, details, details_te, scheduled_date, time_window, address, crop_name, acres, equipment_plate, eta_minutes, driver_lat, driver_lng, status, payment_type, payment_status, total_amount, completion_otp_hash, completion_otp_encrypted, created_at)
     VALUES (?, ?, ?, 'tractor', 'Paddy Field Plowing', 'వరిధాన్యం - ట్రాక్టర్ దుక్కి', 'Mahindra 575 DI (45 HP) with Operator • 5.5 Acres', 'మహీంద్రా 575 DI ఆపరేటర్‌తో • 5.5 ఎకరాలు', '2026-12-19', '07:00 AM', 'Dundigam Village, Nellore District', 'Paddy / Rice', 5.5, 'AP 26 AB 1234', 20, 14.444, 79.987, 'IN_PROGRESS', 'ONLINE', 'PAID', 3050, ?, ?, '2026-12-18T09:00:00Z')
     ON CONFLICT (id) DO NOTHING`,
    ['SVAG2405241234', farmerProfileId, p1ProfileId, seedOtpHash, seedOtpEnc]
  );
  await db.execute(
    `INSERT INTO booking_status_history (id, booking_id, from_status, to_status, note, created_at)
     VALUES ('bsh-seed-1', 'SVAG2405241234', NULL, 'CONFIRMED', 'Booking confirmed', '2026-12-18T09:00:00Z') ON CONFLICT (id) DO NOTHING`
  );
  await db.execute(
    `INSERT INTO booking_status_history (id, booking_id, from_status, to_status, note, created_at)
     VALUES ('bsh-seed-2', 'SVAG2405241234', 'CONFIRMED', 'IN_PROGRESS', 'Operator dispatched to field', '2026-12-19T06:30:00Z') ON CONFLICT (id) DO NOTHING`
  );
  await db.execute(
    `INSERT INTO bookings (id, farmer_id, provider_id, booking_type, title, title_te, details, details_te, scheduled_date, time_window, address, crop_name, acres, equipment_plate, eta_minutes, status, payment_type, payment_status, total_amount, completion_otp_hash, created_at)
     VALUES (?, ?, ?, 'drone', 'Drone Crop Spraying', 'వరిధాన్యం - డ్రోన్ స్ప్రేయింగ్', 'Paddy • 5 Acres • Micron Ultra-Low Spray', 'వరిధాన్యం • 5 ఎకరాలు • మైక్రాన్ స్ప్రే', '2026-12-14', '08:30 AM', 'Dundigam Village, Nellore District', 'Paddy / Rice', 5, 'DRN-AP-401', 0, 'COMPLETED', 'ONLINE', 'PAID', 2500, ?, '2026-12-14T08:00:00Z')
     ON CONFLICT (id) DO NOTHING`,
    ['SVAG2405221122', farmerProfileId, p2ProfileId, seedOtpHash]
  );
  await db.execute(
    `INSERT INTO bookings (id, farmer_id, provider_id, booking_type, title, title_te, details, details_te, scheduled_date, time_window, address, crop_name, acres, status, payment_type, payment_status, total_amount, completion_otp_hash, created_at)
     VALUES (?, ?, ?, 'machine', 'Rotavator Tillage', 'మొక్కజొన్న - రోటా వేటర్', 'Maize Field • 3.5 Acres • 42-Blade Tilling', 'మొక్కజొన్న • 3.5 ఎకరాలు', '2026-12-10', '06:00 AM', 'Dundigam Rural, Nellore District', 'Maize / Corn', 3.5, 'CASH_CLOSED', 'CASH', 'PAID', 1500, ?, '2026-12-10T06:00:00Z')
     ON CONFLICT (id) DO NOTHING`,
    ['SVAG2405180987', farmerProfileId, p1ProfileId, seedOtpHash]
  );
  await db.execute(
    `INSERT INTO bookings (id, farmer_id, provider_id, booking_type, title, title_te, details, details_te, scheduled_date, time_window, address, crop_name, acres, status, payment_type, payment_status, total_amount, completion_otp_hash, created_at)
     VALUES (?, ?, ?, 'machine', 'JCB Land Bund Shaper', 'పత్తి - JCB భూమి చదును', 'Cotton Land • 4 Hours Earth Moving', 'పత్తి పొలం • 4 గంటలు', '2026-12-06', '09:00 AM', 'Dundigam Rural, Nellore District', 'Cotton', 4, 'CANCELLED', 'ONLINE', 'REFUNDED', 1800, ?, '2026-12-06T09:00:00Z')
     ON CONFLICT (id) DO NOTHING`,
    ['SVAG2405150777', farmerProfileId, p1ProfileId, seedOtpHash]
  );

  // 12. Seed sample notifications for Farmer
  await db.execute(
    `INSERT INTO notifications (id, user_id, title, title_te, body, body_te, category, link_url, is_read, created_at)
     VALUES ('notif-seed-1', ?, 'Tractor Dispatched', 'ట్రాక్టర్ బయలుదేరింది', 'Kapa Nani is en route to your Dundigam Village paddy field with Mahindra 575 DI.', 'కాప నాని ట్రాక్టర్‌తో మీ డుండిగం పొలానికి వస్తున్నారు.', 'booking', '/bookings/SVAG2405241234/tracking', 0, '2026-12-19T06:30:00Z')
     ON CONFLICT (id) DO NOTHING`,
    [farmerUserId]
  );
  await db.execute(
    `INSERT INTO notifications (id, user_id, title, title_te, body, body_te, category, link_url, is_read, created_at)
     VALUES ('notif-seed-2', ?, 'Drone Spraying Special Discount', 'డ్రోన్ స్ప్రేయింగ్ 20% ఆఫర్', 'Get 20% off (up to ₹500) on your next spray or store order using coupon KISAN20.', 'కోడ్ KISAN20 ఉపయోగించి 20% తగ్గింపు పొందండి.', 'promo', '/drone', 0, '2026-12-18T11:00:00Z')
     ON CONFLICT (id) DO NOTHING`,
    [farmerUserId]
  );

  // 13. Seed a sample RFQ + pending quotation so Ops Price Review queue has real initial data
  const sampleReqDate = '2026-12-22';
  await db.execute(
    `INSERT INTO service_requests (id, farmer_id, farm_id, service_id, status, scheduled_date, time_window, estimated_units, unit_type, notes)
     VALUES ('req-seed-1', ?, 'farm-nellore-cotton', 'srv-tractor', 'QUOTATIONS_RECEIVED', ?, '08:00 - 12:00', 4, 'acre', 'Need Rotavator tillage before sowing')
     ON CONFLICT (id) DO NOTHING`,
    [farmerProfileId, sampleReqDate]
  );
  await db.execute(
    `INSERT INTO provider_invitations (id, request_id, provider_id, status, distance_km, offer_expires_at)
     VALUES ('inv-seed-1', 'req-seed-1', ?, 'QUOTED', 2.4, '2027-01-31T23:59:59Z')
     ON CONFLICT (id) DO NOTHING`,
    [p1ProfileId]
  );
  await db.execute(
    `INSERT INTO quotations (id, invitation_id, request_id, provider_id, status, total_amount, provider_note, valid_until)
     VALUES ('quote-seed-1', 'inv-seed-1', 'req-seed-1', ?, 'PENDING_REVIEW', 5200, 'Includes fuel & experienced operator', '2027-01-31T23:59:59Z')
     ON CONFLICT (id) DO NOTHING`,
    [p1ProfileId]
  );
  await db.execute(
    `INSERT INTO quotation_lines (id, quotation_id, unit, quantity, unit_rate, mobilization_charge, material_charge, tax_amount, line_total)
     VALUES ('ql-seed-1', 'quote-seed-1', 'acre', 4, 1200, 400, 0, 0, 5200)
     ON CONFLICT (id) DO NOTHING`
  );

  // Sample pending provider KYC for Admin review tab
  await db.execute(`INSERT INTO users (id, phone, status) VALUES ('usr-prov-pending', '+919876543219', 'ACTIVE') ON CONFLICT (id) DO NOTHING`);
  await db.execute(`INSERT INTO user_roles (user_id, role_id) VALUES ('usr-prov-pending', 'role-provider') ON CONFLICT (user_id, role_id) DO NOTHING`);
  await db.execute(
    `INSERT INTO provider_profiles (id, user_id, business_name, contact_person, provider_type, is_verified, is_online, kyc_status, rating)
     VALUES ('prof-prov-pending', 'usr-prov-pending', 'Venkat Sai Farm Machinery', 'Venkat Sai', 'machine', 0, 0, 'PENDING', 4.6)
     ON CONFLICT (id) DO NOTHING`
  );

  logger.info('Idempotent seed data populated successfully.');
}

// Standalone execution script
if (require.main === module) {
  const db = getDatabase();
  runMigrations(db)
    .then(() => seedDatabase(db))
    .then(async () => {
      await db.close();
      logger.info('Database migration and seeding completed.');
      process.exit(0);
    })
    .catch(err => {
      logger.error('Failed to migrate/seed database', err);
      process.exit(1);
    });
}
