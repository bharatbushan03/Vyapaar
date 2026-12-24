// Only the first spoken turn selects a language. Product, shop and customer names stay as listed.
export const phrases = {
  'en-IN': {
    name:'English', intro:'What would you like to buy?', offer:'{shop} has {item} for {price}. Add it to your basket?',
    added:'Added {item}.', more:'Would you like anything else, or are you done?', skipped:'Skipped.',
    clarify:'Say yes to add it or no to skip.', missing:'No match in stock. Try another item or quantity.',
    retry:'Please try again or type your request.', unavailable:'Voice unavailable. Use the buttons or type.',
    yes:'Yes', no:'No', done:'Done', listening:'Listening…', thinking:'Checking…', mic:'Tap to speak',
    checkout:'Choose how to pay', pickup:'Pay on collection', online:'Pay online with UPI', place:'Place pickup order',
    placed:'Order placed', ready:'Ready for pickup', collected:'Collected', code:'Pickup code',
    notify:'Mark {name}’s order for {items} ready and notify them?', unchanged:'Order unchanged.',
    identify:'Choose the correct order below or say the pickup code.', confirm:'Say yes to notify or no to cancel.',
  },
  'hi-IN': {
    name:'हिन्दी', intro:'आप क्या खरीदना चाहेंगे?', offer:'{shop} में {item} {price} में उपलब्ध है। क्या इसे टोकरी में डालूँ?',
    added:'{item} टोकरी में डाल दिया है।', more:'कुछ और चाहिए या खरीदारी पूरी हो गई?', skipped:'इसे छोड़ दिया है।',
    clarify:'जोड़ने के लिए हाँ और छोड़ने के लिए नहीं कहें।', missing:'यह सामान इतनी मात्रा में उपलब्ध नहीं है। दूसरा सामान या मात्रा बताइए।',
    retry:'फिर से कोशिश करें या लिखकर बताएं।', unavailable:'आवाज़ उपलब्ध नहीं है। बटन दबाएँ या लिखें।',
    yes:'हाँ', no:'नहीं', done:'बस इतना ही', listening:'सुन रहे हैं…', thinking:'जाँच हो रही है…', mic:'बोलने के लिए दबाएँ',
    checkout:'भुगतान का तरीका चुनें', pickup:'सामान लेते समय भुगतान करें', online:'यूपीआई से भुगतान करें', place:'ऑर्डर दें',
    placed:'ऑर्डर मिल गया है', ready:'ऑर्डर तैयार है', collected:'सामान ले लिया', code:'पिकअप कोड',
    notify:'{name} का ऑर्डर है {items}। क्या इसे तैयार बताकर उन्हें सूचना भेजूँ?', unchanged:'ऑर्डर में बदलाव नहीं किया।',
    identify:'नीचे सही ऑर्डर चुनें या पिकअप कोड बोलें।', confirm:'सूचना भेजने के लिए हाँ और रद्द करने के लिए नहीं कहें।',
  },
  'mr-IN': {
    name:'मराठी', intro:'तुम्हाला काय घ्यायचे आहे?', offer:'{shop} येथे {item} {price} मध्ये उपलब्ध आहे. टोपलीत टाकू का?',
    added:'{item} टोपलीत टाकले आहे.', more:'आणखी काही हवे आहे की एवढेच?', skipped:'हे वगळले.',
    clarify:'जोडण्यासाठी हो आणि वगळण्यासाठी नाही म्हणा.', missing:'एवढा साठा नाही. दुसरी वस्तू किंवा प्रमाण सांगा.',
    retry:'पुन्हा प्रयत्न करा किंवा लिहा.', unavailable:'आवाज उपलब्ध नाही. बटण दाबा किंवा लिहा.',
    yes:'हो', no:'नाही', done:'एवढेच', listening:'ऐकत आहे…', thinking:'तपासत आहे…', mic:'बोलण्यासाठी दाबा',
    checkout:'पैसे देण्याची पद्धत निवडा', pickup:'वस्तू घेताना पैसे द्या', online:'यूपीआयने पैसे द्या', place:'ऑर्डर द्या',
    placed:'ऑर्डर मिळाली', ready:'ऑर्डर तयार आहे', collected:'वस्तू घेतल्या', code:'पिकअप कोड',
    notify:'{name} यांची ऑर्डर {items} तयार आहे असे कळवू का?', unchanged:'ऑर्डरमध्ये बदल नाही.',
    identify:'खाली योग्य ऑर्डर निवडा किंवा पिकअप कोड सांगा.', confirm:'कळवण्यासाठी हो किंवा रद्द करण्यासाठी नाही म्हणा.',
  },
  'bn-IN': {
    name:'বাংলা', intro:'আপনি কী কিনতে চান?', offer:'{shop} দোকানে {item} পাওয়া যাচ্ছে {price} দামে। ঝুড়িতে রাখব?',
    added:'{item} ঝুড়িতে রাখা হয়েছে।', more:'আর কিছু লাগবে নাকি এইটুকুই?', skipped:'এটি বাদ দিলাম।',
    clarify:'যোগ করতে হ্যাঁ আর বাদ দিতে না বলুন।', missing:'এই পরিমাণে পণ্যটি নেই। অন্য পণ্য বা পরিমাণ বলুন।',
    retry:'আবার চেষ্টা করুন বা লিখুন।', unavailable:'ভয়েস পাওয়া যাচ্ছে না। বোতাম টিপুন বা লিখুন।',
    yes:'হ্যাঁ', no:'না', done:'এইটুকুই', listening:'শুনছি…', thinking:'খুঁজছি…', mic:'বলতে টিপুন',
    checkout:'পেমেন্টের উপায় বাছুন', pickup:'নেওয়ার সময় টাকা দিন', online:'ইউপিআই দিয়ে টাকা দিন', place:'অর্ডার করুন',
    placed:'অর্ডার গৃহীত', ready:'অর্ডার তৈরি', collected:'নেওয়া হয়েছে', code:'পিকআপ কোড',
    notify:'{name} এর {items} অর্ডার তৈরি বলে জানাব?', unchanged:'অর্ডার বদলায়নি।',
    identify:'নিচে সঠিক অর্ডার বাছুন বা পিকআপ কোড বলুন।', confirm:'জানাতে হ্যাঁ বা বাতিল করতে না বলুন।',
  },
  'gu-IN': {
    name:'ગુજરાતી', intro:'તમે શું ખરીદવા માંગો છો?', offer:'{shop} પર {item} {price} માં મળે છે. ટોપલીમાં ઉમેરું?',
    added:'{item} ટોપલીમાં ઉમેર્યું છે.', more:'બીજું કંઈ જોઈએ છે કે આટલું જ?', skipped:'આ છોડી દીધું.',
    clarify:'ઉમેરવા હા અથવા છોડવા ના કહો.', missing:'આટલો સ્ટોક નથી. બીજી વસ્તુ અથવા જથ્થો જણાવો.',
    retry:'ફરી પ્રયાસ કરો અથવા લખો.', unavailable:'અવાજ ઉપલબ્ધ નથી. બટન દબાવો અથવા લખો.',
    yes:'હા', no:'ના', done:'આટલું જ', listening:'સાંભળું છું…', thinking:'તપાસ ચાલુ છે…', mic:'બોલવા માટે દબાવો',
    checkout:'ચુકવણીની રીત પસંદ કરો', pickup:'વસ્તુ લેતી વખતે ચૂકવો', online:'યુપીઆઈથી ચૂકવો', place:'ઓર્ડર આપો',
    placed:'ઓર્ડર મળ્યો', ready:'ઓર્ડર તૈયાર છે', collected:'મળી ગયું', code:'પિકઅપ કોડ',
    notify:'{name} ને {items} નો ઓર્ડર તૈયાર છે એમ જણાવું?', unchanged:'ઓર્ડર બદલાયો નથી.',
    identify:'નીચે યોગ્ય ઓર્ડર પસંદ કરો અથવા પિકઅપ કોડ કહો.', confirm:'જણાવવા હા અથવા રદ કરવા ના કહો.',
  },
  'pa-IN': {
    name:'ਪੰਜਾਬੀ', intro:'ਤੁਸੀਂ ਕੀ ਖਰੀਦਣਾ ਚਾਹੁੰਦੇ ਹੋ?', offer:'{shop} ਵਿਖੇ {item} {price} ਵਿੱਚ ਮਿਲ ਰਿਹਾ ਹੈ। ਟੋਕਰੀ ਵਿੱਚ ਪਾ ਦਿਆਂ?',
    added:'{item} ਟੋਕਰੀ ਵਿੱਚ ਪਾ ਦਿੱਤਾ ਹੈ।', more:'ਹੋਰ ਕੁਝ ਚਾਹੀਦਾ ਹੈ ਜਾਂ ਬੱਸ ਇੰਨਾ ਹੀ?', skipped:'ਇਹ ਛੱਡ ਦਿੱਤਾ ਹੈ।',
    clarify:'ਜੋੜਨ ਲਈ ਹਾਂ ਜਾਂ ਛੱਡਣ ਲਈ ਨਹੀਂ ਕਹੋ।', missing:'ਇੰਨਾ ਸਟਾਕ ਨਹੀਂ ਹੈ। ਹੋਰ ਚੀਜ਼ ਜਾਂ ਮਾਤਰਾ ਦੱਸੋ।',
    retry:'ਦੁਬਾਰਾ ਕੋਸ਼ਿਸ਼ ਕਰੋ ਜਾਂ ਲਿਖੋ।', unavailable:'ਆਵਾਜ਼ ਉਪਲਬਧ ਨਹੀਂ ਹੈ। ਬਟਨ ਦਬਾਓ ਜਾਂ ਲਿਖੋ।',
    yes:'ਹਾਂ', no:'ਨਹੀਂ', done:'ਬੱਸ ਇੰਨਾ ਹੀ', listening:'ਸੁਣ ਰਹੇ ਹਾਂ…', thinking:'ਜਾਂਚ ਹੋ ਰਹੀ ਹੈ…', mic:'ਬੋਲਣ ਲਈ ਦਬਾਓ',
    checkout:'ਭੁਗਤਾਨ ਦਾ ਤਰੀਕਾ ਚੁਣੋ', pickup:'ਸਾਮਾਨ ਲੈਣ ਵੇਲੇ ਭੁਗਤਾਨ ਕਰੋ', online:'ਯੂਪੀਆਈ ਨਾਲ ਭੁਗਤਾਨ ਕਰੋ', place:'ਆਰਡਰ ਦਿਓ',
    placed:'ਆਰਡਰ ਮਿਲ ਗਿਆ', ready:'ਆਰਡਰ ਤਿਆਰ ਹੈ', collected:'ਸਾਮਾਨ ਲੈ ਲਿਆ', code:'ਪਿਕਅੱਪ ਕੋਡ',
    notify:'{name} ਨੂੰ ਦੱਸ ਦਿਆਂ ਕਿ {items} ਦਾ ਆਰਡਰ ਤਿਆਰ ਹੈ?', unchanged:'ਆਰਡਰ ਨਹੀਂ ਬਦਲਿਆ।',
    identify:'ਹੇਠਾਂ ਸਹੀ ਆਰਡਰ ਚੁਣੋ ਜਾਂ ਪਿਕਅੱਪ ਕੋਡ ਦੱਸੋ।', confirm:'ਸੂਚਨਾ ਭੇਜਣ ਲਈ ਹਾਂ ਜਾਂ ਰੱਦ ਕਰਨ ਲਈ ਨਹੀਂ ਕਹੋ।',
  },
  'ta-IN': {
    name:'தமிழ்', intro:'என்ன வாங்க விரும்புகிறீர்கள்?', offer:'{shop} கடையில் {item} {price} விலையில் கிடைக்கிறது. கூடையில் சேர்க்கவா?',
    added:'{item} கூடையில் சேர்க்கப்பட்டது.', more:'வேறு ஏதாவது வேண்டுமா அல்லது இவ்வளவுதானா?', skipped:'இதைத் தவிர்த்துவிட்டேன்.',
    clarify:'சேர்க்க ஆம் அல்லது தவிர்க்க இல்லை என்று சொல்லுங்கள்.', missing:'அந்த அளவு கையிருப்பில் இல்லை. வேறு பொருள் அல்லது அளவைச் சொல்லுங்கள்.',
    retry:'மீண்டும் முயலவும் அல்லது தட்டச்சு செய்யவும்.', unavailable:'குரல் சேவை கிடைக்கவில்லை. பொத்தானை அழுத்தவும் அல்லது தட்டச்சு செய்யவும்.',
    yes:'ஆம்', no:'இல்லை', done:'இவ்வளவுதான்', listening:'கேட்கிறேன்…', thinking:'தேடுகிறேன்…', mic:'பேச அழுத்தவும்',
    checkout:'பணம் செலுத்தும் முறையைத் தேர்ந்தெடுக்கவும்', pickup:'வாங்கும்போது செலுத்தவும்', online:'யுபிஐ மூலம் செலுத்தவும்', place:'ஆர்டர் செய்யவும்',
    placed:'ஆர்டர் பெறப்பட்டது', ready:'ஆர்டர் தயார்', collected:'பெறப்பட்டது', code:'பிக்கப் குறியீடு',
    notify:'{name} கேட்ட {items} தயார் என்று அறிவிக்கவா?', unchanged:'ஆர்டரில் மாற்றம் இல்லை.',
    identify:'கீழே சரியான ஆர்டரைத் தேர்வு செய்யவும் அல்லது பிக்கப் குறியீட்டைச் சொல்லவும்.', confirm:'அறிவிக்க ஆம் அல்லது ரத்து செய்ய இல்லை என்று சொல்லுங்கள்.',
  },
  'te-IN': {
    name:'తెలుగు', intro:'ఏమి కొనాలనుకుంటున్నారు?', offer:'{shop} వద్ద {item} {price} కి లభిస్తుంది. బుట్టలో చేర్చనా?',
    added:'{item} బుట్టలో చేర్చాను.', more:'ఇంకేమైనా కావాలా లేదా ఇంతేనా?', skipped:'ఇది వదిలేశాను.',
    clarify:'చేర్చడానికి అవును లేదా వదిలేయడానికి కాదు అనండి.', missing:'అంత నిల్వ లేదు. వేరే వస్తువు లేదా పరిమాణం చెప్పండి.',
    retry:'మళ్లీ ప్రయత్నించండి లేదా టైప్ చేయండి.', unavailable:'వాయిస్ అందుబాటులో లేదు. బటన్ నొక్కండి లేదా టైప్ చేయండి.',
    yes:'అవును', no:'కాదు', done:'ఇంతే', listening:'వింటున్నాను…', thinking:'చూస్తున్నాను…', mic:'మాట్లాడటానికి నొక్కండి',
    checkout:'చెల్లింపు పద్ధతిని ఎంచుకోండి', pickup:'తీసుకునేటప్పుడు చెల్లించండి', online:'యూపీఐతో చెల్లించండి', place:'ఆర్డర్ చేయండి',
    placed:'ఆర్డర్ వచ్చింది', ready:'ఆర్డర్ సిద్ధంగా ఉంది', collected:'తీసుకున్నారు', code:'పికప్ కోడ్',
    notify:'{name} కి {items} ఆర్డర్ సిద్ధంగా ఉందని తెలియజేయనా?', unchanged:'ఆర్డర్ మారలేదు.',
    identify:'కింద సరైన ఆర్డర్ ఎంచుకోండి లేదా పికప్ కోడ్ చెప్పండి.', confirm:'తెలియజేయడానికి అవును లేదా రద్దు చేయడానికి కాదు అనండి.',
  },
  'kn-IN': {
    name:'ಕನ್ನಡ', intro:'ನೀವು ಏನು ಖರೀದಿಸಲು ಬಯಸುತ್ತೀರಿ?', offer:'{shop} ಅಂಗಡಿಯಲ್ಲಿ {item} {price} ಗೆ ಸಿಗುತ್ತದೆ. ಬುಟ್ಟಿಗೆ ಸೇರಿಸಲೇ?',
    added:'{item} ಬುಟ್ಟಿಗೆ ಸೇರಿಸಿದೆ.', more:'ಇನ್ನೇನಾದರೂ ಬೇಕೇ ಅಥವಾ ಇಷ್ಟೇನಾ?', skipped:'ಇದನ್ನು ಬಿಟ್ಟಿದ್ದೇನೆ.',
    clarify:'ಸೇರಿಸಲು ಹೌದು ಅಥವಾ ಬಿಡಲು ಇಲ್ಲ ಎಂದು ಹೇಳಿ.', missing:'ಅಷ್ಟು ದಾಸ್ತಾನು ಇಲ್ಲ. ಬೇರೆ ವಸ್ತು ಅಥವಾ ಪ್ರಮಾಣ ಹೇಳಿ.',
    retry:'ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ ಅಥವಾ ಟೈಪ್ ಮಾಡಿ.', unavailable:'ಧ್ವನಿ ಸೇವೆ ಲಭ್ಯವಿಲ್ಲ. ಬಟನ್ ಒತ್ತಿ ಅಥವಾ ಟೈಪ್ ಮಾಡಿ.',
    yes:'ಹೌದು', no:'ಇಲ್ಲ', done:'ಇಷ್ಟೇ', listening:'ಕೇಳುತ್ತಿದ್ದೇನೆ…', thinking:'ಪರಿಶೀಲಿಸುತ್ತಿದ್ದೇನೆ…', mic:'ಮಾತನಾಡಲು ಒತ್ತಿ',
    checkout:'ಪಾವತಿ ವಿಧಾನ ಆಯ್ಕೆಮಾಡಿ', pickup:'ಪಡೆಯುವಾಗ ಪಾವತಿಸಿ', online:'ಯುಪಿಐ ಮೂಲಕ ಪಾವತಿಸಿ', place:'ಆರ್ಡರ್ ಮಾಡಿ',
    placed:'ಆರ್ಡರ್ ಸ್ವೀಕರಿಸಲಾಗಿದೆ', ready:'ಆರ್ಡರ್ ಸಿದ್ಧವಾಗಿದೆ', collected:'ಪಡೆಯಲಾಗಿದೆ', code:'ಪಿಕಪ್ ಕೋಡ್',
    notify:'{name} ಅವರಿಗೆ {items} ಆರ್ಡರ್ ಸಿದ್ಧವಾಗಿದೆ ಎಂದು ತಿಳಿಸಲೇ?', unchanged:'ಆರ್ಡರ್ ಬದಲಾಗಿಲ್ಲ.',
    identify:'ಕೆಳಗೆ ಸರಿಯಾದ ಆರ್ಡರ್ ಆಯ್ಕೆಮಾಡಿ ಅಥವಾ ಪಿಕಪ್ ಕೋಡ್ ಹೇಳಿ.', confirm:'ತಿಳಿಸಲು ಹೌದು ಅಥವಾ ರದ್ದುಮಾಡಲು ಇಲ್ಲ ಎಂದು ಹೇಳಿ.',
  },
  'ml-IN': {
    name:'മലയാളം', intro:'എന്താണ് വാങ്ങേണ്ടത്?', offer:'{shop} കടയിൽ {item} {price} ന് ലഭ്യമാണ്. കൊട്ടയിൽ ചേർക്കട്ടെ?',
    added:'{item} കൊട്ടയിൽ ചേർത്തു.', more:'വേറെ എന്തെങ്കിലും വേണോ അതോ ഇത്ര മതിയോ?', skipped:'അത് ഒഴിവാക്കി.',
    clarify:'ചേർക്കാൻ അതെ എന്നോ ഒഴിവാക്കാൻ വേണ്ട എന്നോ പറയുക.', missing:'അത്ര സ്റ്റോക്ക് ഇല്ല. മറ്റൊരു സാധനമോ അളവോ പറയൂ.',
    retry:'വീണ്ടും ശ്രമിക്കുക അല്ലെങ്കിൽ ടൈപ്പ് ചെയ്യുക.', unavailable:'ശബ്ദ സേവനം ലഭ്യമല്ല. ബട്ടൺ അമർത്തുക അല്ലെങ്കിൽ ടൈപ്പ് ചെയ്യുക.',
    yes:'അതെ', no:'വേണ്ട', done:'ഇത്ര മതി', listening:'കേൾക്കുന്നു…', thinking:'പരിശോധിക്കുന്നു…', mic:'സംസാരിക്കാൻ അമർത്തുക',
    checkout:'പണമടയ്ക്കുന്ന രീതി തിരഞ്ഞെടുക്കുക', pickup:'വാങ്ങുമ്പോൾ പണം നൽകുക', online:'യുപിഐ വഴി അടയ്ക്കുക', place:'ഓർഡർ നൽകുക',
    placed:'ഓർഡർ ലഭിച്ചു', ready:'ഓർഡർ തയ്യാർ', collected:'കൈപ്പറ്റി', code:'പിക്കപ്പ് കോഡ്',
    notify:'{name} ഓർഡർ ചെയ്ത {items} തയ്യാറായെന്ന് അറിയിക്കട്ടെ?', unchanged:'ഓർഡർ മാറിയിട്ടില്ല.',
    identify:'താഴെ ശരിയായ ഓർഡർ തിരഞ്ഞെടുക്കുക അല്ലെങ്കിൽ പിക്കപ്പ് കോഡ് പറയുക.', confirm:'അറിയിക്കാൻ അതെ എന്നോ റദ്ദാക്കാൻ വേണ്ട എന്നോ പറയുക.',
  },
};

export type Language = keyof typeof phrases;
export function transactionLanguage(current: Language | undefined, detected: string): Language {
  if (current) return current;
  if (!Object.hasOwn(phrases, detected)) throw new Error('Could not detect the language. Please try a full sentence.');
  return detected as Language;
}

export function fill(template: string, fields: Record<string, string>) {
  return template.replace(/\{(\w+)\}/g, (_, key: string) => fields[key] ?? '');
}
