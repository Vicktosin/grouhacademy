// The clients an intern works with at each simulation company, one per level:
// a small business at Beginner up to an enterprise or multinational at
// Professional. Each is the kind of customer the real company serves (from
// its public product pages and customer stories), doing something real with
// its products. The businesses and people are made up: naming real
// businesses would claim relationships we can't confirm.
//
// Used by lib/simulation/office-life (rethemeOfficeLife) in place of Office
// Life's own practice clients (a bakery, a gym...).

export type SimulationClient = {
  company: string;
  /** Who they are and what they do with the company, after "It is...". */
  business: string;
  role: string;
  /** The contact's name, matched to the voice the workday was written for. */
  female: string;
  male: string;
};

type Level = "Beginner" | "Novice" | "Intermediate" | "Advanced" | "Professional";

const c = (company: string, business: string, role: string, female: string, male: string): SimulationClient => ({ company, business, role, female, male });

export const SIMULATION_CLIENTS: Record<string, Record<Level, SimulationClient>> = {
  paystack: {
    Beginner: c("Kora Threads", "an Instagram fashion vendor in Yaba, Lagos, that has just started taking payments with Paystack Payment Links", "Owner", "Temitope Ajayi", "Tobi Ajayi"),
    Novice: c("Brightfield Schools", "a group of three private schools in Ibadan moving school-fee collection onto Paystack Payment Pages", "Bursar", "Funmilayo Ogunleye", "Femi Ogunleye"),
    Intermediate: c("CarePod Health", "a Lagos healthtech start-up billing monthly care plans with Paystack subscriptions", "Head of Growth", "Ifeoma Chukwu", "Ikenna Chukwu"),
    Advanced: c("Sky Eagle Airways", "a regional airline selling tickets online in Nigeria and Ghana through Paystack Checkout", "Head of Digital Commerce", "Abena Owusu", "Kofi Owusu"),
    Professional: c("Meridian Insurance Group", "a pan-African insurance group moving premium collection in four countries onto Paystack's APIs", "Chief Digital Officer", "Yewande Balogun", "Olumide Balogun"),
  },
  flutterwave: {
    Beginner: c("Ama's Shea", "a Ghanaian shea butter brand selling to customers in Nigeria and Kenya through a Flutterwave Store", "Founder", "Ama Mensah", "Kwame Mensah"),
    Novice: c("Vibe Live Events", "an events company selling concert tickets in Lagos and Nairobi, paid by card and mobile money", "Operations Lead", "Wanjiru Kamau", "Otieno Kamau"),
    Intermediate: c("HomeLink Remit", "a diaspora money-transfer start-up paying out to bank accounts and mobile wallets across Africa", "Product Lead", "Chiamaka Obi", "Chidi Obi"),
    Advanced: c("TransAfrica Freight", "a logistics company collecting payments from shippers in six African countries", "Finance Director", "Aisha Sesay", "Ibrahim Sesay"),
    Professional: c("Globo Streaming", "an international streaming service launching in Nigeria, Kenya and South Africa and collecting local payments", "Head of Africa Payments", "Naledi Dlamini", "Thabo Dlamini"),
  },
  moniepoint: {
    Beginner: c("Iya Bisi Provisions", "a neighbourhood provisions shop in Surulere that takes card and transfer payments on a Moniepoint POS terminal", "Owner", "Bisi Adebayo", "Bayo Adebayo"),
    Novice: c("Hassan POS Hub", "a Moniepoint banking agent in Kano offering cash withdrawals and transfers to traders at Kurmi Market", "Agent", "Hauwa Hassan", "Musa Hassan"),
    Intermediate: c("WellCare Pharmacies", "a chain of six pharmacies in Abuja running its business accounts and POS terminals on Moniepoint", "Operations Manager", "Ngozi Umeh", "Uche Umeh"),
    Advanced: c("Urban Bukka", "a fast-casual restaurant chain with 15 branches using Moniepoint for payments, payroll and a business loan", "Finance Manager", "Halima Yusuf", "Sani Yusuf"),
    Professional: c("Northern Agro Cooperative", "a farmers' cooperative with 2,000 members across three states, paying members and buying inputs through Moniepoint business banking", "General Manager", "Fatima Abdullahi", "Aliyu Abdullahi"),
  },
  gtbank: {
    Beginner: c("Adunni Fabrics", "a fabric seller in Balogun Market growing her customers through GTBank's SME Market Hub", "Owner", "Adunni Lawal", "Akin Lawal"),
    Novice: c("Crestview Academy", "a secondary school in Port Harcourt collecting fees and paying staff through its GTBank account", "Bursar", "Ibiere Horsfall", "Tamuno Horsfall"),
    Intermediate: c("Delta Builders", "a construction company applying for an SME loan and moving its payroll to GTBank", "Finance Manager", "Ese Omoregie", "Osas Omoregie"),
    Advanced: c("Bight Shipping Agencies", "a shipping agency paying foreign suppliers in dollars and euros through GTBank's trade services", "Head of Treasury", "Nkechi Okafor", "Emeka Okafor"),
    Professional: c("Continental Telecoms", "a telecoms company with 4,000 staff moving salaries, collections and treasury to GTBank corporate banking", "Group Treasurer", "Folasade Coker", "Tunde Coker"),
  },
  jumia: {
    Beginner: c("PhonePlug NG", "a phone accessories seller in Computer Village, Ikeja, who has just opened a seller account on Jumia", "Owner", "Blessing Eze", "Chinedu Eze"),
    Novice: c("Nature's Glow", "a Nigerian skincare brand selling on Jumia and getting ready for Black Friday", "Brand Manager", "Damilola Ojo", "Dayo Ojo"),
    Intermediate: c("HomeCraft Appliances", "an appliance distributor with 400 products on Jumia that uses Jumia's warehouses for delivery", "E-commerce Manager", "Kemi Oladipo", "Kunle Oladipo"),
    Advanced: c("Lumo Mobile", "an international phone brand running an official store and launch campaigns on Jumia in three countries", "Head of Online Sales", "Grace Achieng", "Brian Achieng"),
    Professional: c("Sunrise Consumer Goods", "a multinational food and household goods company running official stores and campaigns on Jumia in five African markets", "Regional E-commerce Director", "Mariam Diop", "Moussa Diop"),
  },
  chowdeck: {
    Beginner: c("Amala Express", "a small amala spot in Yaba that has just joined Chowdeck for deliveries", "Owner", "Kafayat Bello", "Kamal Bello"),
    Novice: c("Suya Republic", "a suya grill with two outlets in Lekki that gets most of its orders through Chowdeck", "Manager", "Zainab Garba", "Umar Garba"),
    Intermediate: c("FreshCart Supermarket", "a neighbourhood supermarket in Ikeja selling groceries for delivery on Chowdeck", "Operations Lead", "Chioma Nwosu", "Obinna Nwosu"),
    Advanced: c("Urban Chops", "a restaurant chain with 12 kitchens in Lagos and Abuja that relies on Chowdeck for delivery", "Head of Operations", "Toyin Akande", "Segun Akande"),
    Professional: c("Golden Crest Burgers", "an international burger chain opening 20 outlets in Nigeria and planning delivery with Chowdeck", "Country Delivery Manager", "Rachel Adeyemi", "David Adeyemi"),
  },
  meta: {
    Beginner: c("Glam by Zee", "a make-up artist in Abuja who finds clients on Instagram and books them on WhatsApp Business", "Founder", "Zainab Idris", "Zayd Idris"),
    Novice: c("Ankara Avenue", "a fashion brand selling across Nigeria through Instagram Shops and WhatsApp catalogues", "Founder", "Ronke Martins", "Rotimi Martins"),
    Intermediate: c("FoodieNaija", "a food creator with 300,000 Instagram followers turning content into brand partnerships", "Creator", "Tolu Peters", "Tayo Peters"),
    Advanced: c("Harbor Bank", "a retail bank running customer service on WhatsApp and ad campaigns on Facebook and Instagram", "Head of Digital Marketing", "Uzo Ibe", "Uche Ibe"),
    Professional: c("Nova Telecom", "a pan-African telecoms brand running a multi-country campaign across Facebook, Instagram and WhatsApp", "Regional Marketing Director", "Amina Juma", "Hassan Juma"),
  },
  google: {
    Beginner: c("Sparkle Laundry", "a laundry service in Ikeja that wants more customers to find it on Google Search and Maps", "Owner", "Joy Okon", "Ekene Okon"),
    Novice: c("Tutorly", "an online tutoring start-up running its first Google Ads campaigns", "Founder", "Adaeze Nnaji", "Kelechi Nnaji"),
    Intermediate: c("TravelBeta", "an online travel agency using Google Ads, Analytics and YouTube to sell holidays", "Marketing Manager", "Bimpe Salami", "Wale Salami"),
    Advanced: c("MediLink Hospitals", "a hospital group moving its staff to Google Workspace and its records systems to Google Cloud", "IT Director", "Ngozi Eke", "Nnamdi Eke"),
    Professional: c("AfriRetail Group", "a retail group with stores in five countries moving its data and online shop to Google Cloud", "Chief Technology Officer", "Lerato Mokoena", "Sipho Mokoena"),
  },
  salesforce: {
    Beginner: c("HopeBridge Foundation", "a non-profit in Lagos tracking its donors and volunteers in Salesforce for the first time", "Programme Officer", "Esther Daniels", "Samuel Daniels"),
    Novice: c("Prime Realty", "an estate agency using Sales Cloud to follow up buyers and tenants", "Sales Manager", "Lola Benson", "Lanre Benson"),
    Intermediate: c("SwiftNet Broadband", "an internet provider moving its customer support into Service Cloud", "Head of Customer Service", "Patience Udoh", "Aniekan Udoh"),
    Advanced: c("Crestline Bank", "a mid-size bank building a single view of its customers in Salesforce", "Head of CRM", "Oyinda Sowande", "Bolaji Sowande"),
    Professional: c("Atlas Energy", "a multinational energy company rolling Salesforce out to sales and service teams in eight countries", "Global CRM Programme Director", "Claire Mensah", "Kwesi Mensah"),
  },
  microsoft: {
    Beginner: c("Ola & Partners", "a small accounting firm in Abuja moving its email and files to Microsoft 365", "Managing Partner", "Olaide Ola", "Olawale Ola"),
    Novice: c("BrightStart Schools", "a group of schools using Microsoft Teams and Office for teachers and students", "ICT Coordinator", "Mercy Etim", "Ekpo Etim"),
    Intermediate: c("FinTrack Microfinance", "a microfinance bank moving its customer apps to Azure", "IT Manager", "Rukayat Sule", "Rasheed Sule"),
    Advanced: c("Harbour Manufacturing", "a manufacturer rolling Dynamics 365 and Copilot out to 800 staff", "Head of IT", "Ijeoma Okeke", "Ifeanyi Okeke"),
    Professional: c("Sahel Health Network", "a regional health network in five West African countries moving patient systems to Azure under strict security and privacy rules", "Chief Information Officer", "Mariama Bah", "Ousmane Bah"),
  },
};

/** Deliverables named for one kind of practice client (a menu, a family), said generally for a company's client. */
export const SIMULATION_PROJECTS: Record<string, string> = {
  "a menu API": "a product catalogue API",
  "a bookings API": "an orders API",
  "a family safety check-up": "a staff account safety check-up",
};
