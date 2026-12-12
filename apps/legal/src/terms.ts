export interface LegalSection {
  heading: string;
  body: string;
}

export interface TermsContent {
  title: string;
  subtitle: string;
  sections: LegalSection[];
}

export const TERMS_CONTENT: Record<'en' | 'hi', TermsContent> = {
  en: {
    title: 'Anvaddya Farms — Terms of Use (Draft v1)',
    subtitle: 'PLACEHOLDER — founder and legal counsel to review before public launch.',
    sections: [
      {
        heading: '1. Eligibility (18+ Only)',
        body: 'Anvaddya Farms is intended solely for farmers, field agents, and agricultural staff aged 18 years or older in India.',
      },
      {
        heading: '2. Advisory Nature of Crop & Weather Information',
        body: 'Crop recommendations, care schedules, weather risk alerts, and mandi price trends are informational decision-support tools. They do not guarantee crop yield, weather outcomes, or market prices. Always verify critical inputs with local agriculture officers.',
      },
      {
        heading: '3. Concierge Service Requests',
        body: 'Submitting a service request shares your requested details and GPS/plot location with our operations team so we can coordinate offline support. Submission does not create a binding contract or payment obligation inside the Phase 1 app.',
      },
      {
        heading: '4. Acceptable Use & Account Integrity',
        body: 'Provide accurate plot boundaries and contact details. Do not attempt to bypass access controls, impersonate another farmer, or submit automated spam requests.',
      },
      {
        heading: '5. Privacy & Data Protection',
        body: 'Personal data handling is governed by the Anvaddya Farms Privacy Notice under the Digital Personal Data Protection Act, 2023 and Rules, 2025.',
      },
      {
        heading: '6. Governing Law & Contact',
        body: 'These Terms are governed by the laws of India. For questions or grievances, contact the Grievance Officer listed in the Privacy Notice (PLACEHOLDER).',
      },
    ],
  },
  hi: {
    title: 'अन्वद्य फ़ार्म्स — उपयोग की शर्तें (प्रारूप v1)',
    subtitle: 'PLACEHOLDER — सार्वजनिक लॉन्च से पहले कानूनी समीक्षा आवश्यक है।',
    sections: [
      {
        heading: '1. पात्रता (केवल 18+ उपयोगकर्ता)',
        body: 'अन्वद्य फ़ार्म्स का उपयोग केवल भारत में 18 वर्ष या उससे अधिक आयु के किसानों, फ़ील्ड एजेंटों और कृषि स्टाफ़ के लिए है।',
      },
      {
        heading: '2. फ़सल व मौसम सलाह की प्रकृति',
        body: 'फ़सल सिफ़ारिशें, देखभाल योजना, मौसम जोखिम चेतावनियाँ और मंडी भाव के रुझान केवल सहायक जानकारी हैं। ये किसी निश्चित उपज, मौसम या मंडी मूल्य की गारंटी नहीं देते।',
      },
      {
        heading: '3. सेवा अनुरोध (चरण 1)',
        body: 'सेवा अनुरोध भेजने पर आपकी लोकेशन व विवरण हमारी टीम के साथ साझा किए जाते हैं ताकि वे ऑफ़लाइन सहायता की व्यवस्था कर सकें। चरण 1 ऐप में इससे कोई ऑनलाइन भुगतान दायित्व नहीं बनता।',
      },
      {
        heading: '4. उचित उपयोग',
        body: 'कृपया अपने खेत और संपर्क की सही जानकारी दर्ज करें। किसी अन्य व्यक्ति के खाते का दुरुपयोग या स्वचालित स्पैम अनुरोध न भेजें।',
      },
      {
        heading: '5. निजता और डेटा सुरक्षा',
        body: 'आपका व्यक्तिगत डेटा डिजिटल व्यक्तिगत डेटा संरक्षण अधिनियम, 2023 के अंतर्गत अन्वद्य फ़ार्म्स निजता सूचना के अनुसार सुरक्षित किया जाता है।',
      },
      {
        heading: '6. लागू कानून एवं संपर्क',
        body: 'ये शर्तें भारत के कानूनों के अधीन हैं। किसी भी प्रश्न या शिकायत के लिए निजता सूचना में दिए गए शिकायत अधिकारी (PLACEHOLDER) से संपर्क करें।',
      },
    ],
  },
};
