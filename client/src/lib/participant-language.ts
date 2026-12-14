const english = {
  today: "Today", learn: "Learn", plan: "My Plan", earnings: "Earnings", mentor: "Daily guidance", next: "Continue",
  explore: "Explore approved opportunities", apply: "Review your application", offer: "Review your offer and policies",
  train: "Continue your training", review: "Check your reviewer’s feedback", task: "Open assigned work", report: "Review today’s work",
  wait: "Check your training status", retry: "Reload your workspace", goal: "Your monthly goal", hours: "Available hours today",
  records: "My applications", help: "Help", profile: "Profile", enroll: "Enroll in approved training"
};
type Labels = typeof english;
function labels(values: string[]): Labels {
  return Object.fromEntries(Object.keys(english).map((key, index) => [key, values[index]])) as Labels;
}
const translations: Record<string, Labels> = {
  en: english,
  hi: labels(["आज", "सीखें", "मेरी योजना", "कमाई", "आज का मार्गदर्शन", "आगे बढ़ें", "स्वीकृत अवसर देखें", "अपना आवेदन देखें", "प्रस्ताव और नीतियाँ पढ़ें", "प्रशिक्षण जारी रखें", "समीक्षक की प्रतिक्रिया देखें", "सौंपा गया काम खोलें", "आज का काम देखें", "प्रशिक्षण की स्थिति देखें", "फिर से लोड करें", "मासिक लक्ष्य", "आज उपलब्ध घंटे", "मेरे आवेदन", "सहायता", "प्रोफ़ाइल", "स्वीकृत प्रशिक्षण में नाम दर्ज करें"]),
  ta: labels(["இன்று", "கற்றல்", "என் திட்டம்", "வருமானம்", "தினசரி வழிகாட்டல்", "தொடரவும்", "அங்கீகரிக்கப்பட்ட வாய்ப்புகள்", "உங்கள் விண்ணப்பத்தைப் பார்க்கவும்", "பணி வாய்ப்பையும் விதிகளையும் படிக்கவும்", "பயிற்சியைத் தொடரவும்", "மதிப்பாய்வாளரின் கருத்து", "ஒதுக்கப்பட்ட பணியைத் திறக்கவும்", "இன்றைய பணியைப் பார்க்கவும்", "பயிற்சி நிலையைப் பார்க்கவும்", "மீண்டும் ஏற்றவும்", "மாத இலக்கு", "இன்று கிடைக்கும் மணிநேரம்", "என் விண்ணப்பங்கள்", "உதவி", "சுயவிவரம்", "அங்கீகரிக்கப்பட்ட பயிற்சியில் சேரவும்"]),
  ml: labels(["ഇന്ന്", "പഠനം", "എന്റെ പദ്ധതി", "വരുമാനം", "ദിവസത്തെ മാർഗനിർദേശം", "തുടരുക", "അംഗീകൃത അവസരങ്ങൾ കാണുക", "അപേക്ഷ പരിശോധിക്കുക", "ഓഫറും നയങ്ങളും വായിക്കുക", "പരിശീലനം തുടരുക", "പരിശീലകന്റെ അഭിപ്രായം കാണുക", "ഏൽപ്പിച്ച ജോലി തുറക്കുക", "ഇന്നത്തെ ജോലി പരിശോധിക്കുക", "പരിശീലന നില കാണുക", "വീണ്ടും തുറക്കുക", "പ്രതിമാസ ലക്ഷ്യം", "ഇന്ന് ലഭ്യമായ മണിക്കൂറുകൾ", "എന്റെ അപേക്ഷകൾ", "സഹായം", "പ്രൊഫൈൽ", "അംഗീകൃത പരിശീലനത്തിൽ ചേരുക"]),
  kn: labels(["ಇಂದು", "ಕಲಿಕೆ", "ನನ್ನ ಯೋಜನೆ", "ಗಳಿಕೆ", "ದೈನಂದಿನ ಮಾರ್ಗದರ್ಶನ", "ಮುಂದುವರಿಸಿ", "ಅನುಮೋದಿತ ಅವಕಾಶಗಳು", "ನಿಮ್ಮ ಅರ್ಜಿಯನ್ನು ಪರಿಶೀಲಿಸಿ", "ಆಫರ್ ಮತ್ತು ನೀತಿಗಳನ್ನು ಓದಿ", "ತರಬೇತಿ ಮುಂದುವರಿಸಿ", "ಮಾರ್ಗದರ್ಶಕರ ಪ್ರತಿಕ್ರಿಯೆ ನೋಡಿ", "ನಿಯೋಜಿತ ಕೆಲಸ ತೆರೆಯಿರಿ", "ಇಂದಿನ ಕೆಲಸ ಪರಿಶೀಲಿಸಿ", "ತರಬೇತಿ ಸ್ಥಿತಿ ನೋಡಿ", "ಮತ್ತೆ ತೆರೆಯಿರಿ", "ಮಾಸಿಕ ಗುರಿ", "ಇಂದು ಲಭ್ಯವಿರುವ ಗಂಟೆಗಳು", "ನನ್ನ ಅರ್ಜಿಗಳು", "ಸಹಾಯ", "ಪ್ರೊಫೈಲ್", "ಅನುಮೋದಿತ ತರಬೇತಿಗೆ ಸೇರಿ"])
};
export function participantLanguage(language?: string) {
  return language && Object.prototype.hasOwnProperty.call(translations, language) ? language : "en";
}
export function participantLabels(language?: string) {
  return translations[participantLanguage(language)];
}
export type GuidanceAction = "explore" | "apply" | "offer" | "train" | "review" | "task" | "report" | "wait" | "retry" | "enroll";

const planCopy = {
  en: {
    intro: "Choose a skill and tell your mentor how much time you have to practise.", direction: "Your direction",
    outcome: "What do you want to learn or achieve?", reason: "Why does it matter to you?", nextStep: "What is one step you can take next?",
    time: "Hours available each day", save: "Save plan", update: "Update plan", saved: "Your personal goal was saved.",
    learnGate: "Training opens when you accept a reviewed offer. You can then enroll from your application and see your first lesson here.",
    earningsGate: "Approved incentives and paid earnings will appear here after your work is verified."
  },
  hi: {
    intro: "एक कौशल चुनें और अपने मार्गदर्शक को बताएँ कि आप अभ्यास के लिए कितना समय दे सकते हैं।", direction: "आपका लक्ष्य",
    outcome: "आप क्या सीखना या हासिल करना चाहते हैं?", reason: "यह आपके लिए क्यों ज़रूरी है?", nextStep: "आपका अगला कदम क्या होगा?",
    time: "हर दिन उपलब्ध घंटे", save: "योजना सहेजें", update: "योजना अपडेट करें", saved: "आपका लक्ष्य सहेजा गया।",
    learnGate: "समीक्षित प्रस्ताव स्वीकार करने के बाद अपने आवेदन से प्रशिक्षण में नाम दर्ज करें। आपका पहला पाठ यहाँ दिखेगा।",
    earningsGate: "आपके काम के सत्यापन के बाद स्वीकृत प्रोत्साहन और भुगतान की गई कमाई यहाँ दिखेगी।"
  },
  ta: {
    intro: "ஒரு திறனைத் தேர்ந்தெடுத்து, பயிற்சிக்காக எவ்வளவு நேரம் ஒதுக்க முடியும் என்பதை உங்கள் வழிகாட்டியிடம் தெரிவிக்கவும்.", direction: "உங்கள் இலக்கு",
    outcome: "நீங்கள் என்ன கற்க அல்லது அடைய விரும்புகிறீர்கள்?", reason: "இது உங்களுக்கு ஏன் முக்கியம்?", nextStep: "உங்கள் அடுத்த படி என்ன?",
    time: "தினமும் ஒதுக்கக்கூடிய மணிநேரம்", save: "திட்டத்தைச் சேமிக்கவும்", update: "திட்டத்தைப் புதுப்பிக்கவும்", saved: "உங்கள் இலக்கு சேமிக்கப்பட்டது.",
    learnGate: "மதிப்பாய்வு செய்யப்பட்ட வாய்ப்பை ஏற்ற பிறகு, உங்கள் விண்ணப்பத்திலிருந்து பயிற்சியில் சேரவும். முதல் பாடம் இங்கே தோன்றும்.",
    earningsGate: "உங்கள் பணி சரிபார்க்கப்பட்ட பிறகு அங்கீகரிக்கப்பட்ட ஊக்கத்தொகையும் வழங்கப்பட்ட வருமானமும் இங்கே தோன்றும்."
  },
  ml: {
    intro: "ഒരു കഴിവ് തിരഞ്ഞെടുക്കൂ. പരിശീലനത്തിനായി എത്ര സമയം മാറ്റിവയ്ക്കാമെന്ന് മാർഗദർശിയെ അറിയിക്കൂ.", direction: "നിങ്ങളുടെ ലക്ഷ്യം",
    outcome: "എന്താണ് പഠിക്കാനോ നേടാനോ ആഗ്രഹിക്കുന്നത്?", reason: "ഇത് നിങ്ങൾക്ക് പ്രധാനമാകുന്നത് എന്തുകൊണ്ട്?", nextStep: "അടുത്തതായി എന്ത് ചെയ്യാൻ കഴിയും?",
    time: "ദിവസവും ലഭ്യമായ മണിക്കൂറുകൾ", save: "പദ്ധതി സേവ് ചെയ്യുക", update: "പദ്ധതി പുതുക്കുക", saved: "നിങ്ങളുടെ ലക്ഷ്യം സേവ് ചെയ്തു.",
    learnGate: "പരിശോധിച്ച ഓഫർ സ്വീകരിച്ച ശേഷം അപേക്ഷയിൽ നിന്ന് പരിശീലനത്തിൽ ചേരാം. ആദ്യ പാഠം ഇവിടെ കാണാം.",
    earningsGate: "നിങ്ങളുടെ ജോലി പരിശോധിച്ച ശേഷം അംഗീകരിച്ച പ്രോത്സാഹനത്തുകയും ലഭിച്ച വരുമാനവും ഇവിടെ കാണാം."
  },
  kn: {
    intro: "ಕೌಶಲ್ಯವನ್ನು ಆರಿಸಿ ಮತ್ತು ಅಭ್ಯಾಸಕ್ಕೆ ಎಷ್ಟು ಸಮಯ ನೀಡಬಹುದು ಎಂದು ನಿಮ್ಮ ಮಾರ್ಗದರ್ಶಕರಿಗೆ ತಿಳಿಸಿ.", direction: "ನಿಮ್ಮ ಗುರಿ",
    outcome: "ನೀವು ಏನನ್ನು ಕಲಿಯಲು ಅಥವಾ ಸಾಧಿಸಲು ಬಯಸುತ್ತೀರಿ?", reason: "ಇದು ನಿಮಗೆ ಏಕೆ ಮುಖ್ಯ?", nextStep: "ನೀವು ಮುಂದೆ ಯಾವ ಹೆಜ್ಜೆ ಇಡಬಹುದು?",
    time: "ಪ್ರತಿದಿನ ಲಭ್ಯವಿರುವ ಗಂಟೆಗಳು", save: "ಯೋಜನೆ ಉಳಿಸಿ", update: "ಯೋಜನೆ ನವೀಕರಿಸಿ", saved: "ನಿಮ್ಮ ಗುರಿಯನ್ನು ಉಳಿಸಲಾಗಿದೆ.",
    learnGate: "ಪರಿಶೀಲಿಸಲಾದ ಆಫರ್ ಸ್ವೀಕರಿಸಿದ ಬಳಿಕ ನಿಮ್ಮ ಅರ್ಜಿಯಿಂದ ತರಬೇತಿಗೆ ಸೇರಿ. ಮೊದಲ ಪಾಠ ಇಲ್ಲಿ ಕಾಣಿಸುತ್ತದೆ.",
    earningsGate: "ನಿಮ್ಮ ಕೆಲಸ ಪರಿಶೀಲಿಸಿದ ಬಳಿಕ ಅನುಮೋದಿತ ಪ್ರೋತ್ಸಾಹಧನ ಮತ್ತು ಪಾವತಿಸಿದ ಗಳಿಕೆ ಇಲ್ಲಿ ಕಾಣಿಸುತ್ತದೆ."
  }
};
export function participantPlanCopy(language?: string) {
  return planCopy[participantLanguage(language) as keyof typeof planCopy];
}

const headerCopy = {
  en: { darkMode: "Dark mode", records: "Workspace records", notifications: "Notifications", unread: "Unread", all: "All", read: "Read", open: "View all notifications", caughtUp: "You're all caught up", empty: "No unread notifications.", noResults: "No notifications here yet.", locked: "Notifications are not enabled for this account yet.", unavailable: "Notifications are temporarily unavailable.", account: "Account menu", signOut: "Sign out", more: "Load more", markRead: "Mark read", markUnread: "Mark unread" },
  ml: { darkMode: "ഡാർക്ക് മോഡ്", records: "പ്രവർത്തന രേഖകൾ", notifications: "അറിയിപ്പുകൾ", unread: "വായിക്കാത്തവ", all: "എല്ലാം", read: "വായിച്ചവ", open: "എല്ലാ അറിയിപ്പുകളും കാണുക", caughtUp: "എല്ലാ അറിയിപ്പുകളും വായിച്ചു", empty: "വായിക്കാത്ത അറിയിപ്പുകളില്ല.", noResults: "ഇവിടെ ഇപ്പോൾ അറിയിപ്പുകളില്ല.", locked: "ഈ അക്കൗണ്ടിൽ അറിയിപ്പുകൾ ഇതുവരെ ലഭ്യമല്ല.", unavailable: "അറിയിപ്പുകൾ താൽക്കാലികമായി ലഭ്യമല്ല.", account: "അക്കൗണ്ട് മെനു", signOut: "സൈൻ ഔട്ട്", more: "കൂടുതൽ കാണുക", markRead: "വായിച്ചതായി അടയാളപ്പെടുത്തുക", markUnread: "വായിക്കാത്തതായി അടയാളപ്പെടുത്തുക" },
  hi: { darkMode: "डार्क मोड", records: "कार्यक्षेत्र के रिकॉर्ड", notifications: "सूचनाएँ", unread: "अपठित", all: "सभी", read: "पठित", open: "सभी सूचनाएँ देखें", caughtUp: "आपने सभी सूचनाएँ पढ़ ली हैं", empty: "कोई अपठित सूचना नहीं है।", noResults: "यहाँ अभी कोई सूचना नहीं है।", locked: "इस खाते के लिए सूचनाएँ अभी सक्रिय नहीं हैं।", unavailable: "सूचनाएँ फ़िलहाल उपलब्ध नहीं हैं।", account: "खाता मेन्यू", signOut: "साइन आउट", more: "और देखें", markRead: "पठित चिह्नित करें", markUnread: "अपठित चिह्नित करें" },
  ta: { darkMode: "இருண்ட பயன்முறை", records: "பணியிடப் பதிவுகள்", notifications: "அறிவிப்புகள்", unread: "படிக்காதவை", all: "அனைத்தும்", read: "படித்தவை", open: "அனைத்து அறிவிப்புகளையும் பார்க்க", caughtUp: "அனைத்து அறிவிப்புகளையும் படித்துவிட்டீர்கள்", empty: "படிக்காத அறிவிப்புகள் இல்லை.", noResults: "இங்கு அறிவிப்புகள் எதுவும் இல்லை.", locked: "இந்தக் கணக்கில் அறிவிப்புகள் இன்னும் செயல்படுத்தப்படவில்லை.", unavailable: "அறிவிப்புகள் தற்காலிகமாகக் கிடைக்கவில்லை.", account: "கணக்கு மெனு", signOut: "வெளியேறு", more: "மேலும் பார்க்க", markRead: "படித்ததாகக் குறி", markUnread: "படிக்காததாகக் குறி" },
  kn: { darkMode: "ಡಾರ್ಕ್ ಮೋಡ್", records: "ಕಾರ್ಯಕ್ಷೇತ್ರದ ದಾಖಲೆಗಳು", notifications: "ಅಧಿಸೂಚನೆಗಳು", unread: "ಓದದವು", all: "ಎಲ್ಲವೂ", read: "ಓದಿದವು", open: "ಎಲ್ಲಾ ಅಧಿಸೂಚನೆಗಳನ್ನು ನೋಡಿ", caughtUp: "ಎಲ್ಲಾ ಅಧಿಸೂಚನೆಗಳನ್ನು ಓದಿದ್ದೀರಿ", empty: "ಓದದ ಅಧಿಸೂಚನೆಗಳಿಲ್ಲ.", noResults: "ಇಲ್ಲಿ ಇನ್ನೂ ಅಧಿಸೂಚನೆಗಳಿಲ್ಲ.", locked: "ಈ ಖಾತೆಗೆ ಅಧಿಸೂಚನೆಗಳು ಇನ್ನೂ ಸಕ್ರಿಯವಾಗಿಲ್ಲ.", unavailable: "ಅಧಿಸೂಚನೆಗಳು ತಾತ್ಕಾಲಿಕವಾಗಿ ಲಭ್ಯವಿಲ್ಲ.", account: "ಖಾತೆ ಮೆನು", signOut: "ಸೈನ್ ಔಟ್", more: "ಇನ್ನಷ್ಟು ನೋಡಿ", markRead: "ಓದಿರುವುದಾಗಿ ಗುರುತಿಸಿ", markUnread: "ಓದಿಲ್ಲವೆಂದು ಗುರುತಿಸಿ" }
};
export function participantHeaderCopy(language?: string) {
  return headerCopy[participantLanguage(language) as keyof typeof headerCopy];
}

export function participantInitials(name: string, language?: string) {
  const parts = name.trim().split(/\s+/);
  const first = Array.from(parts[0])[0] ?? "";
  const last = parts.length > 1 ? Array.from(parts[parts.length - 1])[0] : "";
  return (first + last).toLocaleUpperCase(language);
}
