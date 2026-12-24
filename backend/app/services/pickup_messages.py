"""Keep each pickup alert in the order's language, even after another order starts."""

# New pickup title, seller announcement, ready title, customer notification.
MESSAGES = {
    "en-IN": ("New pickup", "{customer} ordered {items}. Please keep it ready.",
              "Ready for pickup", "Your order is ready at {shop}. Show your pickup code in Orders."),
    "hi-IN": ("नया ऑर्डर", "{customer} ने {items} का ऑर्डर दिया है। कृपया इसे तैयार रखें।",
              "ऑर्डर तैयार है", "{shop} पर आपका ऑर्डर तैयार है। ऑर्डर में दिया गया पिकअप कोड दिखाएँ।"),
    "mr-IN": ("नवीन ऑर्डर", "{customer} यांनी {items} मागवले आहे. कृपया तयार ठेवा.",
              "ऑर्डर तयार आहे", "{shop} येथे तुमची ऑर्डर तयार आहे. ऑर्डरमधील पिकअप कोड दाखवा."),
    "bn-IN": ("নতুন অর্ডার", "{customer} অর্ডার করেছেন {items}। দয়া করে তৈরি রাখুন।",
              "অর্ডার তৈরি", "{shop} থেকে আপনার অর্ডার নিয়ে যান। অর্ডারে দেওয়া পিকআপ কোড দেখান।"),
    "gu-IN": ("નવો ઓર્ડર", "{customer} એ {items} મંગાવ્યું છે. કૃપા કરીને તૈયાર રાખો.",
              "ઓર્ડર તૈયાર છે", "{shop} પર તમારો ઓર્ડર તૈયાર છે. ઓર્ડરમાં આપેલો પિકઅપ કોડ બતાવો."),
    "pa-IN": ("ਨਵਾਂ ਆਰਡਰ", "{customer} ਨੇ {items} ਮੰਗਵਾਇਆ ਹੈ। ਕਿਰਪਾ ਕਰਕੇ ਤਿਆਰ ਰੱਖੋ।",
              "ਆਰਡਰ ਤਿਆਰ ਹੈ", "{shop} ਵਿਖੇ ਤੁਹਾਡਾ ਆਰਡਰ ਤਿਆਰ ਹੈ। ਆਰਡਰ ਵਿੱਚ ਦਿੱਤਾ ਪਿਕਅੱਪ ਕੋਡ ਦਿਖਾਓ।"),
    "ta-IN": ("புதிய ஆர்டர்", "{customer} ஆர்டர் செய்தது {items}. தயார் செய்து வைக்கவும்.",
              "ஆர்டர் தயார்", "{shop} கடையில் உங்கள் ஆர்டர் தயார். ஆர்டரில் உள்ள பிக்கப் குறியீட்டைக் காட்டவும்."),
    "te-IN": ("కొత్త ఆర్డర్", "{customer} ఆర్డర్ చేసినవి {items}. దయచేసి సిద్ధంగా ఉంచండి.",
              "ఆర్డర్ సిద్ధంగా ఉంది", "{shop} వద్ద మీ ఆర్డర్ సిద్ధంగా ఉంది. ఆర్డర్‌లోని పికప్ కోడ్ చూపించండి."),
    "kn-IN": ("ಹೊಸ ಆರ್ಡರ್", "{customer} ಆರ್ಡರ್ ಮಾಡಿರುವುದು {items}. ದಯವಿಟ್ಟು ಸಿದ್ಧವಾಗಿಡಿ.",
              "ಆರ್ಡರ್ ಸಿದ್ಧವಾಗಿದೆ", "{shop} ನಲ್ಲಿ ನಿಮ್ಮ ಆರ್ಡರ್ ಸಿದ್ಧವಾಗಿದೆ. ಆರ್ಡರ್‌ನಲ್ಲಿರುವ ಪಿಕಪ್ ಕೋಡ್ ತೋರಿಸಿ."),
    "ml-IN": ("പുതിയ ഓർഡർ", "{customer} ഓർഡർ ചെയ്തത് {items}. ദയവായി തയ്യാറാക്കി വയ്ക്കുക.",
              "ഓർഡർ തയ്യാർ", "{shop} ൽ നിങ്ങളുടെ ഓർഡർ തയ്യാറാണ്. ഓർഡറിലെ പിക്കപ്പ് കോഡ് കാണിക്കുക."),
}


def pickup_message(language: str, shop: str, customer: str, items: str, seller: bool):
    new, prepare, ready, collect = MESSAGES[language]
    if seller:
        return {"title": f"{new} · {shop}", "body": prepare.format(customer=customer, items=items)}
    return {"title": ready, "body": collect.format(shop=shop)}
