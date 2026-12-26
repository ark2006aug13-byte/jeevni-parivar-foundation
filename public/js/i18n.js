/**
 * Lightweight bilingual (EN | HI) translation layer persisted in localStorage.
 */

const STORAGE_KEY = 'jpf_lang';

const translations = {
  en: {
    'nav.about': 'About',
    'nav.programs': 'Our work',
    'nav.rescue': 'Rescue',
    'nav.projects': 'Projects',
    'nav.impact': 'Impact',
    'nav.gallery': 'Gallery',
    'nav.events': 'Events',
    'nav.getInvolved': 'Get involved',
    'nav.contact': 'Contact',
    'hero.titlePrefix': 'Together, we create',
    'hero.titleAccent': 'a better tomorrow.',
    'hero.description':
      'Compassion, opportunity and community action across animal welfare, women empowerment, skill development, sports and the environment.',
    'hero.exploreWork': 'Explore our work',
    'hero.joinMission': 'Join our mission',
    'home.programsTitle': 'Five ways to create change.',
    'home.programsIntro': 'Explore our five core areas of focus.',
    'home.aboutEyebrow': 'About the foundation',
    'home.aboutTitle': 'Compassion. Dignity. Opportunity. Action.',
    'home.aboutCta': 'About us',
    'home.projectsTitle': 'Work on the ground.',
    'home.projectsCta': 'View all projects',
    'home.impactTitle': 'Impact, backed by evidence.',
    'home.impactCta': 'View impact',
    'home.galleryTitle': 'Moments that matter.',
    'home.galleryCta': 'View gallery',
    'home.eventsTitle': 'Meet us in the community.',
    'home.eventsCta': 'All events',
    'home.involvedTitle': 'Be a part of the change.',
    'home.involvedIntro': 'Give your time, knowledge or expertise.',
    'home.partnerTitle': 'Partner with us to create meaningful impact.',
    'home.partnerDesc': 'We welcome enquiries from institutions, businesses and community organisations.',
    'home.partnerCta': 'CSR & partnership enquiries',
    'home.contactTitle': 'Let’s start a conversation.',
    'home.contactDesc': 'Contact us to learn more about participation, projects and partnerships.',
    'rescue.title': 'Animal rescue & adoption',
    'rescue.desc': 'Report an injured or distressed animal in your neighbourhood or follow active recovery and adoption cases.',
    'rescue.formTitle': 'Report an animal in distress',
    'rescue.casesTitle': 'Active & recent rescue cases',
    'rescue.submit': 'Submit rescue report',
    'donate.title': 'Support our mission',
    'donate.desc': 'Donation, impact estimation and fund transparency information.',
    'donate.calcTitle': 'Estimate your impact',
    'donate.fundTitle': 'Illustrative fund allocation',
    'form.enquiryTitle': 'Send an enquiry',
    'form.name': 'Your name',
    'form.email': 'Email address',
    'form.phone': 'Phone number',
    'form.type': 'Enquiry type',
    'form.message': 'Message',
    'form.submitEnquiry': 'Submit enquiry',
    'footer.explore': 'Explore',
    'footer.getInvolved': 'Get involved',
    'footer.info': 'Information',
    'footer.rescue': 'Animal rescue',
    'footer.donations': 'Donations',
    'footer.staff': 'Staff workspace'
  },
  hi: {
    'nav.about': 'हमारे बारे में',
    'nav.programs': 'हमारा कार्य',
    'nav.rescue': 'पशु बचाव',
    'nav.projects': 'परियोजनाएं',
    'nav.impact': 'प्रभाव',
    'nav.gallery': 'गैलरी',
    'nav.events': 'कार्यक्रम',
    'nav.getInvolved': 'जुड़ें',
    'nav.contact': 'संपर्क',
    'hero.titlePrefix': 'आइए मिलकर बनाएं',
    'hero.titleAccent': 'एक बेहतर कल।',
    'hero.description':
      'पशु कल्याण, महिला सशक्तिकरण, कौशल विकास, खेल और पर्यावरण संरक्षण के माध्यम से करुणा, अवसर और सामुदायिक पहल।',
    'hero.exploreWork': 'हमारे कार्य देखें',
    'hero.joinMission': 'मिशन से जुड़ें',
    'home.programsTitle': 'बदलाव के पांच प्रमुख क्षेत्र।',
    'home.programsIntro': 'हमारे पांच मुख्य कार्य क्षेत्रों को जानें।',
    'home.aboutEyebrow': 'फाउंडेशन के बारे में',
    'home.aboutTitle': 'करुणा। गरिमा। अवसर। कार्य।',
    'home.aboutCta': 'हमारे बारे में',
    'home.projectsTitle': 'ज़मीनी स्तर पर कार्य।',
    'home.projectsCta': 'सभी परियोजनाएं',
    'home.impactTitle': 'प्रमाणित सामाजिक प्रभाव।',
    'home.impactCta': 'प्रभाव देखें',
    'home.galleryTitle': 'यादगार झलकियां।',
    'home.galleryCta': 'गैलरी देखें',
    'home.eventsTitle': 'समुदाय के साथ कार्यक्रम।',
    'home.eventsCta': 'सभी कार्यक्रम',
    'home.involvedTitle': 'बदलाव का हिस्सा बनें।',
    'home.involvedIntro': 'अपना समय, ज्ञान या अनुभव साझा करें।',
    'home.partnerTitle': 'सार्थक बदलाव के लिए हमारे साथ जुड़ें।',
    'home.partnerDesc': 'हम संस्थानों, व्यवसायों और सामुदायिक संगठनों के सहयोग का स्वागत करते हैं।',
    'home.partnerCta': 'CSR और साझेदारी पूछताछ',
    'home.contactTitle': 'आइए संवाद शुरू करें।',
    'home.contactDesc': 'सहभागिता, परियोजनाओं और साझेदारी के बारे में अधिक जानने के लिए संपर्क करें।',
    'rescue.title': 'पशु बचाव एवं दत्तक ग्रहण',
    'rescue.desc': 'अपने आसपास घायल या संकटग्रस्त पशु की सूचना दें या उपचार और दत्तक ग्रहण के मामलों को देखें।',
    'rescue.formTitle': 'संकटग्रस्त पशु की सूचना दें',
    'rescue.casesTitle': 'सक्रिय और हालिया बचाव मामले',
    'rescue.submit': 'बचाव रिपोर्ट भेजें',
    'donate.title': 'हमारे मिशन का समर्थन करें',
    'donate.desc': 'दान, प्रभाव आकलन और फंड पारदर्शिता की जानकारी।',
    'donate.calcTitle': 'अपने योगदान का प्रभाव देखें',
    'donate.fundTitle': 'अनुमानित फंड उपयोग',
    'form.enquiryTitle': 'संपर्क संदेश भेजें',
    'form.name': 'आपका नाम',
    'form.email': 'ईमेल पता',
    'form.phone': 'फ़ोन नंबर',
    'form.type': 'पूछताछ का प्रकार',
    'form.message': 'संदेश',
    'form.submitEnquiry': 'संदेश भेजें',
    'footer.explore': 'जानकारी',
    'footer.getInvolved': 'सहभागिता',
    'footer.info': 'विवरण',
    'footer.rescue': 'पशु बचाव',
    'footer.donations': 'सहयोग व दान',
    'footer.staff': 'स्टाफ कार्यक्षेत्र'
  }
};

let currentLang = 'en';

try {
  const saved = typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_KEY) : null;
  if (saved === 'hi' || saved === 'en') {
    currentLang = saved;
  }
} catch {
  // Ignore storage access errors in restricted browser contexts.
}

export function getLang() {
  return currentLang;
}

export function setLang(lang) {
  currentLang = lang === 'hi' ? 'hi' : 'en';
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEY, currentLang);
    }
  } catch {
    // Ignore storage access errors.
  }
  applyStaticTranslations();
  return currentLang;
}

export function toggleLang() {
  return setLang(currentLang === 'en' ? 'hi' : 'en');
}

export function t(key, fallback = '') {
  return translations[currentLang]?.[key] ?? translations.en[key] ?? fallback;
}

export function applyStaticTranslations() {
  if (typeof document === 'undefined') return;
  document.documentElement.lang = currentLang;

  document.querySelectorAll('[data-i18n]').forEach((el) => {
    const key = el.getAttribute('data-i18n');
    const value = t(key);
    if (value) el.textContent = value;
  });

  const btn = document.getElementById('langToggle');
  if (btn) {
    btn.setAttribute('aria-pressed', String(currentLang === 'hi'));
    btn.setAttribute(
      'aria-label',
      currentLang === 'en' ? 'Switch language to Hindi' : 'Switch language to English'
    );
    btn.innerHTML =
      currentLang === 'en'
        ? '<span class="lang-active">EN</span> | हिं'
        : 'EN | <span class="lang-active">हिं</span>';
  }
}
