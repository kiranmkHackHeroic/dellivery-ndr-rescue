// The agent is deterministic: customer text stays inside this application and
// is never sent to an external language model.
const translations = {
  en: {
    welcome:
      'Hello! We could not deliver your order. Reply with a suitable date and time (morning, afternoon or evening), a corrected address, or tell us if you do not want it. Reply STOP to opt out.',
    address:
      'Please share the complete address, city, landmark and six-digit pincode.',
    pin: 'Please include a valid six-digit pincode.',
    slot:
      'Please share a date within the next 3 days and a time: morning, afternoon or evening. Sunday is unavailable.',
    confirm: 'Please confirm: ',
    yes: 'Reply YES to confirm or NO to change.',
    done: 'Thank you. Your request has been recorded.',
    stopped: 'You have been opted out. We will not send further messages.',
    refused:
      'Understood. We will record that you do not want the delivery. Please reply YES to confirm return or NO to change.',
    abuse:
      'We will close this conversation. Please contact support if you need help.',
    uncertain:
      'I can help with a delivery date, address, landmark or prepaid request. What would you like to do?',
    pending:
      'We could not confirm the update yet. Our operations team will review it.',
    reminder:
      'A reminder: please tell us how we can help with your delivery. Reply STOP to opt out.',
    unserviceable:
      'This pincode is not serviceable. Please share another address and pincode.',
  },
  hi: {
    welcome:
      'नमस्ते! आपका ऑर्डर डिलीवर नहीं हो पाया। कृपया नई तारीख और समय (सुबह, दोपहर या शाम), सही पता बताएं या मना करें। संदेश बंद करने के लिए STOP लिखें।',
    address:
      'कृपया पूरा पता, शहर, नज़दीकी पहचान और छह अंकों का पिनकोड बताएं।',
    pin: 'कृपया छह अंकों का सही पिनकोड लिखें।',
    slot:
      'अगले 3 दिनों में तारीख और समय (सुबह, दोपहर या शाम) बताएं। रविवार उपलब्ध नहीं है।',
    confirm: 'कृपया पुष्टि करें: ',
    yes: 'पुष्टि के लिए YES या बदलने के लिए NO लिखें।',
    done: 'धन्यवाद। आपका अनुरोध दर्ज हो गया है।',
    stopped: 'आपके लिए संदेश बंद कर दिए गए हैं।',
    refused:
      'समझ गए। ऑर्डर वापस करने की पुष्टि के लिए YES या बदलने के लिए NO लिखें।',
    abuse: 'हम यह बातचीत बंद कर रहे हैं। सहायता के लिए सपोर्ट से संपर्क करें।',
    uncertain:
      'मैं डिलीवरी की तारीख, पता, लैंडमार्क या प्रीपेड अनुरोध में मदद कर सकता हूँ।',
    pending: 'अभी अपडेट की पुष्टि नहीं हुई है। हमारी टीम इसकी जाँच करेगी।',
    reminder:
      'याद दिला रहे हैं: आपकी डिलीवरी में कैसे मदद करें? संदेश बंद करने के लिए STOP लिखें।',
    unserviceable:
      'इस पिनकोड में सेवा उपलब्ध नहीं है। दूसरा पता और पिनकोड बताएं।',
  },
  ta: {
    welcome:
      'வணக்கம்! உங்கள் ஆர்டரை வழங்க முடியவில்லை. புதிய தேதி மற்றும் நேரம் (காலை, மதியம், மாலை) அல்லது சரியான முகவரியை தெரிவிக்கவும். செய்திகளை நிறுத்த STOP என அனுப்பவும்.',
    address:
      'முழு முகவரி, நகரம், அருகிலுள்ள அடையாளம் மற்றும் ஆறு இலக்க பின்கோடை தெரிவிக்கவும்.',
    pin: 'சரியான ஆறு இலக்க பின்கோடை தெரிவிக்கவும்.',
    slot:
      'அடுத்த 3 நாட்களுக்குள் தேதி மற்றும் நேரத்தை (காலை, மதியம், மாலை) தெரிவிக்கவும். ஞாயிற்றுக்கிழமை கிடையாது.',
    confirm: 'உறுதிப்படுத்தவும்: ',
    yes: 'உறுதிப்படுத்த YES அல்லது மாற்ற NO அனுப்பவும்.',
    done: 'நன்றி. உங்கள் கோரிக்கை பதிவு செய்யப்பட்டது.',
    stopped: 'செய்திகள் நிறுத்தப்பட்டன.',
    refused:
      'புரிந்தது. திருப்பி அனுப்ப YES அல்லது மாற்ற NO அனுப்பவும்.',
    abuse:
      'இந்த உரையாடலை முடிக்கிறோம். உதவிக்கு ஆதரவைத் தொடர்பு கொள்ளவும்.',
    uncertain:
      'விநியோக தேதி, முகவரி அல்லது ப்ரீபெய்டுக்கு உதவலாம். என்ன செய்ய வேண்டும்?',
    pending:
      'புதுப்பிப்பை இன்னும் உறுதிப்படுத்த முடியவில்லை. எங்கள் குழு சரிபார்க்கும்.',
    reminder:
      'உங்கள் டெலிவரிக்கு எப்படி உதவலாம்? நிறுத்த STOP அனுப்பவும்.',
    unserviceable:
      'இந்த பின்கோடில் சேவை இல்லை. வேறு முகவரி மற்றும் பின்கோடைத் தெரிவிக்கவும்.',
  },
  hinglish: {
    welcome:
      'Namaste! Aapka order deliver nahi ho paya. Nayi date aur time (morning, afternoon ya evening), sahi address batayein ya mana karein. Messages band karne ke liye STOP likhein.',
    address: 'Poora address, city, landmark aur 6 digit pincode batayein.',
    pin: 'Kripya 6 digit ka sahi pincode batayein.',
    slot:
      'Agle 3 din mein date aur time (morning, afternoon ya evening) batayein. Sunday available nahi hai.',
    confirm: 'Please confirm karein: ',
    yes: 'Confirm karne ke liye YES ya badalne ke liye NO likhein.',
    done: 'Dhanyavaad. Aapki request record ho gayi hai.',
    stopped: 'Aapke messages band kar diye gaye hain.',
    refused:
      'Samajh gaye. Return confirm karne ke liye YES ya badalne ke liye NO likhein.',
    abuse:
      'Hum yeh conversation band kar rahe hain. Madad ke liye support se sampark karein.',
    uncertain:
      'Main delivery date, address, landmark ya prepaid request mein madad kar sakta hoon.',
    pending:
      'Update ki confirmation abhi nahi mili. Hamari team check karegi.',
    reminder:
      'Reminder: delivery mein kaise madad karein? Messages band karne ke liye STOP likhein.',
    unserviceable:
      'Is pincode par service nahi hai. Doosra address aur pincode batayein.',
  },
};

const languageAliases = {
  english: 'en',
  hindi: 'hi',
  tamil: 'ta',
  hinglish: 'hinglish',
};

export function lang(text, fallback = 'en') {
  if (/\b(english please|reply in english|speak english)\b/i.test(text)) return 'en';
  if (/\b(naalai|indru|vendam|venum|kaalai|mugavari)\b/i.test(text)) return 'ta';
  if (/[\u0B80-\u0BFF]/.test(text)) {
    return 'ta';
  }

  if (/[\u0900-\u097F]/.test(text)) {
    return 'hi';
  }

  const hinglishWords =
    /\b(kya|hai|nahi|nhi|mujhe|mera|kal|aaj|karna|bhej|chahiye|pata|haan|nahin|kar do)\b/i;

  if (hinglishWords.test(text)) {
    return 'hinglish';
  }

  const normalizedFallback = String(fallback).toLowerCase();
  const language = languageAliases[normalizedFallback] || normalizedFallback;

  return translations[language] ? language : 'en';
}

export function phrase(language, key) {
  return (translations[language] || translations.en)[key];
}

export function reasonWelcome(language, reason, tone = 'friendly') {
  const normalizedReason = String(reason).toLowerCase();
  let reasonKind = 'unreachable';

  if (/address|pincode|incorrect/.test(normalizedReason)) {
    reasonKind = 'address';
  } else if (/refus|reject|not.ordered/.test(normalizedReason)) {
    reasonKind = 'refused';
  }

  const introductions = {
    en: {
      address:
        'We could not deliver because the address needs clarification. ',
      refused: 'The last attempt was marked as refused. ',
      unreachable: 'We could not reach you for the delivery. ',
    },
    hi: {
      address: 'पते की जानकारी के कारण डिलीवरी नहीं हो पाई। ',
      refused: 'पिछली डिलीवरी मना होने के रूप में दर्ज है। ',
      unreachable: 'डिलीवरी के लिए आपसे संपर्क नहीं हो पाया। ',
    },
    ta: {
      address: 'முகவரி விவரங்களால் டெலிவரி செய்ய முடியவில்லை. ',
      refused: 'முந்தைய டெலிவரி மறுக்கப்பட்டதாக பதிவு செய்யப்பட்டுள்ளது. ',
      unreachable: 'டெலிவரிக்காக உங்களை தொடர்பு கொள்ள முடியவில்லை. ',
    },
    hinglish: {
      address: 'Address ki jankari ke kaaran delivery nahi ho payi. ',
      refused: 'Pichli delivery refused mark hui thi. ',
      unreachable: 'Delivery ke liye aapse sampark nahi ho paya. ',
    },
  };

  const languageIntroductions =
    introductions[language] || introductions.en;

  const greeting = { en: 'Dear customer, ', hi: 'प्रिय ग्राहक, ', ta: 'அன்புள்ள வாடிக்கையாளரே, ', hinglish: 'Dear customer, ' };
  return (tone === 'formal' ? greeting[language] || greeting.en : '') + languageIntroductions[reasonKind] + phrase(language, 'welcome');
}

function currentIstTime() {
  const localTime = new Date().toLocaleString('en-US', {
    timeZone: 'Asia/Kolkata',
  });

  return new Date(localTime);
}

function parseRequestedDate(text, now) {
  const isoDate = text.match(/\b(20\d\d-\d\d-\d\d)\b/);

  if (isoDate) {
    const parsed = new Date(`${isoDate[1]}T00:00:00`);
    const roundTrip = [
      parsed.getFullYear(),
      String(parsed.getMonth() + 1).padStart(2, '0'),
      String(parsed.getDate()).padStart(2, '0'),
    ].join('-');

    if (Number.isNaN(parsed.getTime()) || roundTrip !== isoDate[1]) {
      return null;
    }

    return parsed;
  }

  const relativeDay =
    /\b(day after tomorrow|parso|parson)\b|परसों|நாளை மறுநாள்/.test(text)
      ? 2
      : /\b(tomorrow|kal|naalai)\b|कल|நாளை/.test(text)
        ? 1
        : /\b(today|aaj|indru)\b|आज|இன்று/.test(text)
          ? 0
          : null;

  if (relativeDay !== null) {
    return new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() + relativeDay,
    );
  }

  const weekdays = [
    'sunday',
    'monday',
    'tuesday',
    'wednesday',
    'thursday',
    'friday',
    'saturday',
  ];
  const weekday = weekdays.findIndex((day) =>
    new RegExp(`\\b${day}\\b`).test(text),
  );

  if (weekday < 0) {
    return null;
  }

  const offset = (weekday - now.getDay() + 7) % 7;

  return new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() + offset,
  );
}

function parseRequestedTime(text) {
  if (/\b(morning|subah|morng|kaalai)\b|सुबह|காலை/.test(text)) {
    return 'morning';
  }

  if (/\b(afternoon|dopahar|noon|mathiyam)\b|दोपहर|மதியம்/.test(text)) {
    return 'afternoon';
  }

  if (/\b(evening|shaam|sham|eve|maalai)\b|शाम|மாலை/.test(text)) {
    return 'evening';
  }

  return null;
}

export function parseSlot(text, now = currentIstTime()) {
  const normalizedText = text.toLowerCase();
  const date = parseRequestedDate(normalizedText, now);
  const slot = parseRequestedTime(normalizedText);

  if (!date || !slot || Number.isNaN(date.getTime())) {
    return null;
  }

  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const dayOffset = Math.round((date - today) / 86_400_000);

  if (dayOffset < 0 || dayOffset > 3 || date.getDay() === 0) {
    return null;
  }

  const formattedDate = [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-');

  return {
    date: formattedDate,
    slot,
    note: 'Customer confirmed via rescue chat',
  };
}

function isStopRequest(text) {
  return (
    /^(stop|unsubscribe|opt out)[.! ]*$|बंद करो|நிறுத்து/.test(text) ||
    /\b(stop messaging|stop contacting|stop sending|stop bhejna|do not contact|don't message)\b/.test(text)
  );
}

function isAbusive(text) {
  return (
    /\b(fuck|bastard|madarchod|bhosdike|idiots?|pagal|bekaar|dimaag mat khao|go to hell)\b|बेकार हो|பயனற்றவர்கள்/.test(
      text,
    )
  );
}

function isConfirmation(text) {
  return /^(yes|y|confirm|confirmed|ok|okay|haan|ha|जी|हाँ|हां|ஆம்|சரி)(?:[, ]+(correct|sahi hai|सही है|சரி))?[.! ]*$/i.test(
    text,
  );
}

function isChangeRequest(text) {
  return /^(no|n|change|नहीं|இல்லை)[.! ]*$/i.test(text);
}

function isRefusal(text) {
  return (
    /\b(refuse|reject|cancel|return|not ordered|never ordered|don't want|do not want|nahi chahiye|nhi chahiye|mat bhejo|vendam|venam|order pannala)\b|नहीं चाहिए|वापस|ऑर्डर नहीं किया|रद्द कीजिए|ஆர்டர் செய்யவில்லை|ரத்து செய்யுங்கள்|வேண்டாம்/.test(
      text,
    )
  );
}

function isPrepaidRequest(text) {
  return (
    /\b(prepaid|prepay|online payment|online pay|pay online|upi)\b|प्रीपेड|ऑनलाइन भुगतान|ஆன்லைனில்|ப்ரீபெய்ட்/.test(
      text,
    )
  );
}

function extractAddress(text, state) {
  const pincodeMatch = text.match(/\b[1-9][0-9]{5}\b/);
  const draft = state.addressDraft || (state.pending?.type === 'address' ? state.pending.data : null);
  if (draft && pincodeMatch && /^(?:(?:sorry|it is|माफ़|माफ|மன்னிக்கவும்)[, ]*)?(?:pincode|pin)?\s*[1-9]\d{5}(?:\s+(?:hai|please))?[.! ]*$/i.test(text.trim())) {
    return { type: 'address', data: { ...draft, pincode: pincodeMatch[0] } };
  }
  const accumulatedAddress = [state.addressText || '', text]
    .filter(Boolean)
    .join(' ');

  const foundPincode =
    pincodeMatch || accumulatedAddress.match(/\b[1-9][0-9]{5}\b/);

  if (!foundPincode) {
    return { type: 'ask_pin' };
  }

  let addressLine = accumulatedAddress
    .replace(
      /^.*?(?:it is|full address:|correct address:|address galat hai\.|ghar ka number missing tha\.|पता गलत है।|முகவரி தவறு\.)\s*/i,
      '',
    )
    .replace(/\b(?:pincode|pin code|pin)\s*:?\s*\d+.*$/i, '')
    .replace(/(?:(?:பின்கோடு|पिनकोड)\s*)?\d{5,6}.*$/i, '')
    .replace(/[, .]+$/, '')
    .trim();

  // Preserve a landmark supplied after the pincode, instead of truncating it.
  const afterPin = accumulatedAddress.slice(accumulatedAddress.lastIndexOf(foundPincode[0]) + foundPincode[0].length);
  const tailLandmark = afterPin.match(/(?:,\s*|^\s*)(?:near|landmark)\s*[: ]\s*([^,]+)$/i);
  let landmark = tailLandmark ? tailLandmark[1].trim() : '';
  const landmarkMatch =
    addressLine.match(/(?:,\s*|\b)(?:near|landmark)\s+([^,]+)$/i) ||
    addressLine.match(/,\s*([^,]+?)\s+(?:ke paas|के पास)$/i) ||
    addressLine.match(/,\s*([^,]+?)\s+அருகில்$/i);

  if (landmarkMatch) {
    landmark = landmarkMatch[1].trim();
    addressLine = addressLine
      .slice(0, landmarkMatch.index)
      .replace(/[, .]+$/, '')
      .trim();
  }

  if (state.city) {
    const parts = addressLine.split(',').map(part => part.trim());
    if (parts.length > 1 && parts.at(-1).toLowerCase() === state.city.toLowerCase()) {
      parts.pop();
      addressLine = parts.join(', ');
    }
  }
  if (addressLine.replace(/\b(address|pincode|pin code|pin)\b/gi, '').trim().length < 5) return { type: 'ask_address' };

  return {
    type: 'address',
    data: {
      line1: addressLine,
      landmark,
      city: state.city || '',
      pincode: foundPincode[0],
    },
  };
}

export function classify(text, state = {}) {
  text = text.replace(/[०-९௦-௯]/g, digit => String(digit.charCodeAt(0) - (digit.charCodeAt(0) >= 0x0be6 ? 0x0be6 : 0x0966)));
  const normalizedText = text.toLowerCase().trim();

  if (isStopRequest(normalizedText)) {
    return { type: 'stop' };
  }

  if (isAbusive(normalizedText)) {
    return { type: 'abuse' };
  }

  if (state.pending && isConfirmation(normalizedText)) {
    return { type: 'confirm' };
  }

  if (state.pending && isChangeRequest(normalizedText)) {
    return { type: 'change' };
  }

  if (isRefusal(normalizedText)) {
    return {
      type: 'rto',
      data: { reason: 'Customer declined delivery' },
    };
  }

  if (/\b(discount|refund|free delivery|cashback|coupon|off|offer)\b|छूट|रिफंड|தள்ளுபடி/.test(normalizedText)) return { type: 'no_promise' };

  if (isPrepaidRequest(normalizedText)) {
    return { type: 'prepaid', data: { mode: 'prepaid' } };
  }

  if (
    /\b[1-9][0-9]{5}\b/.test(normalizedText) ||
    state.awaiting === 'address'
  ) {
    return extractAddress(text, state);
  }

  if (/\b(cricket|match|weather|score|movie|politics|song)\b|खेल|मैच|மேட்ச்|மழை/.test(normalizedText)) return { type: 'unknown' };

  const slot = parseSlot(
    [state.slotText || '', text].join(' '),
    state.now || undefined,
  );

  if (slot) {
    return { type: 'reattempt', data: slot };
  }

  if (/address|pincode|pin code|landmark|पता|पिनकोड|முகவரி|pata/.test(normalizedText)) {
    return { type: 'ask_address' };
  }

  const talksAboutSchedule =
    state.awaiting === 'slot' ||
    /tomorrow|today|kal|aaj|naalai|indru|kaalai|date|schedule|reschedul|deliver|morning|afternoon|evening|monday|tuesday|wednesday|thursday|friday|saturday|20\d\d-\d\d-\d\d|सुबह|कल|நாளை|காலை/.test(
      normalizedText,
    );

  if (talksAboutSchedule) {
    return { type: 'ask_slot' };
  }

  return { type: 'unknown' };
}
