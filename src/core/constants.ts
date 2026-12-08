export const TRANSLATION_LANGUAGE_ID = "novel-translation";

// 控制「開啟比對畫面時是否自動套用詞彙表自動完成語言模式」的設定鍵，預設開啟。
export const GLOSSARY_AUTOCOMPLETE_ENABLED_SETTING_KEY = "novelTranslate.glossaryAutocomplete.enabled";

// 控制「開啟比對畫面時，翻譯稿是否顯示在左側」的設定鍵，預設開啟（翻譯在左、原文在右）。
export const COMPARE_TRANSLATION_ON_LEFT_SETTING_KEY = "novelTranslate.compareView.translationOnLeft";

// 控制詞彙表自動完成的比對模式："exact"（只比對完全相同的文字前綴）
// 或 "phonetic"（文字前綴之外，游標前一字同音〔含聲調〕也會推薦）。
export const GLOSSARY_AUTOCOMPLETE_MATCH_MODE_SETTING_KEY = "novelTranslate.glossaryAutocomplete.matchMode";

// 控制「在譯文同一行輸入觸發文字時，推薦原文同一行標點符號」功能是否啟用，預設開啟。
export const PUNCTUATION_SUGGEST_ENABLED_SETTING_KEY = "novelTranslate.punctuationSuggest.enabled";

// 觸發標點符號推薦用的文字，使用者在譯文那一行輸入到跟這個值完全相同時就會跳出推薦清單。
// 詞彙推薦（GLOSSARY_SUGGEST_ENABLED_SETTING_KEY）共用同一個觸發文字與快捷鍵，
// 兩者的結果會合併顯示在同一份推薦清單裡。
export const PUNCTUATION_SUGGEST_TRIGGER_TEXT_SETTING_KEY = "novelTranslate.punctuationSuggest.triggerText";

// 控制標點符號推薦是否比對出現次數：原文同一行某個標點出現幾次，就只在譯文那一行
// 已填入的次數「少於」原文次數時才繼續推薦，次數補齊後就不再推薦。
// 關閉則回到只看「有沒有出現過」，不論次數都會一直推薦。預設開啟。
export const PUNCTUATION_SUGGEST_COUNT_CHECK_ENABLED_SETTING_KEY =
  "novelTranslate.punctuationSuggest.countCheckEnabled";

// 控制「在譯文同一行輸入觸發文字時，推薦原文同一行出現過的詞彙表詞條」功能是否啟用，預設開啟。
// 跟標點符號推薦共用同一組觸發文字／快捷鍵，只是各自獨立的啟用開關，合併顯示在同一份推薦清單裡。
export const GLOSSARY_SUGGEST_ENABLED_SETTING_KEY = "novelTranslate.glossarySuggest.enabled";

// 控制詞彙推薦是否比對出現次數：原文同一行某詞條出現幾次，就只在譯文那一行
// 已填入的對應譯名次數「少於」原文次數時才繼續推薦，次數補齊後就不再推薦。
// 關閉則回到只看「有沒有出現過」，不論次數都會一直推薦。預設開啟。
export const GLOSSARY_SUGGEST_COUNT_CHECK_ENABLED_SETTING_KEY = "novelTranslate.glossarySuggest.countCheckEnabled";

// 新增作品時預先填入的原文／譯文語言代碼，留空代表不啟用預設值。
export const DEFAULT_SOURCE_LANGUAGE_SETTING_KEY = "novelTranslate.defaultLanguage.source";
export const DEFAULT_TARGET_LANGUAGE_SETTING_KEY = "novelTranslate.defaultLanguage.target";
