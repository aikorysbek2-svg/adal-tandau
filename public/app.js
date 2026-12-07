
/* ========================================
   АДАЛ ТАҢДАУ — ВИРТУАЛДЫ КӨМЕКШІ
   ЖЫЛДАМ ДАУЫС НҰСҚАСЫ
======================================== */

// Чат элементтері
const chatForm = document.getElementById("chat-form");
const messageInput = document.getElementById("message-input");
const chatMessages = document.getElementById("chat-messages");
const sendButton = document.getElementById("send-button");

// Микрофон
const micButton = document.getElementById("mic-button");
const voiceStatus = document.getElementById("voice-status");

// Робот
const floatingRobotButton = document.getElementById("floating-robot-button");
const robotSpeechBubble = document.getElementById("robot-speech-bubble");
const robotSoundIcon = document.getElementById("robot-sound-icon");
const robotStatusDot = document.getElementById("robot-status-dot");

// Айнымалылар
let recognition = null;
let isListening = false;
let isSpeaking = false;
let isProcessing = false;

let currentAudio = null;
let currentAudioResolve = null;
let speechGeneration = 0;

let lastChatText = "";
let robotVoiceEnabled = true;
let introPlayed = false;

let quizSpeechEnabled = false;
let quizStarted = false;
let quizInView = false;
let quizTransition = 0;

let browserVoices = [];


/* ========================================
   САЙТТЫ ТАНЫСТЫРУ
======================================== */

const INTRO_TEXT =
    "Сәлеметсіз бе! АДАЛ ТАҢДАУ сайтына қош келдіңіз! " +
    "Мен сіздің виртуалды көмекшіңізбін. " +
    "Бұл сайт сыбайлас жемқорлықтың алдын алу, адалдық пен әділдікті насихаттау мақсатында жасалған. " +
    "Мұнда сіз сыбайлас жемқорлық туралы ақпаратпен таныса аласыз. " +
    "Өзіңізді қызықтырған сұрақтарды чатқа жаза аласыз немесе микрофон арқылы қоя аласыз. " +
    "Мен сізге сұрақтарыңызға жауап беруге көмектесемін. " +
    "Оң жақ төменгі бұрыштағы роботты бассаңыз, мен чаттағы соңғы жауабымды дауыстап оқып беремін. " +
    "Сонымен қатар сайтта біліміңізді тексеруге арналған тест бөлімі бар. " +
    "АДАЛ ТАҢДАУ – адалдық әр адамның таңдауынан басталады!";


/* ========================================
   РОБОТТЫҢ КӨРІНІСІ
======================================== */

function updateRobotAppearance() {
    if (!floatingRobotButton) return;

    floatingRobotButton.classList.toggle(
        "robot-active",
        robotVoiceEnabled
    );

    floatingRobotButton.classList.toggle(
        "robot-speaking",
        isSpeaking
    );

    if (robotSoundIcon) {
        robotSoundIcon.textContent = isSpeaking ? "🔊" : "🔈";
    }

    if (robotStatusDot) {
        robotStatusDot.classList.toggle("active", isSpeaking);
    }
}

function updateRobotBubble(text) {
    if (!robotSpeechBubble || !text) return;

    robotSpeechBubble.textContent = text;
    robotSpeechBubble.classList.add("visible");
}


/* ========================================
   ЧАТҚА ХАБАР ҚОСУ
======================================== */

function addMessage(text, type) {
    const message = document.createElement("div");

    message.className = `message ${type}-message`;
    message.textContent = text;

    if (chatMessages) {
        chatMessages.appendChild(message);
        chatMessages.scrollTop = chatMessages.scrollHeight;
    }

    if (type === "bot") {
        lastChatText = text;
    }

    return message;
}

function showLoading() {
    const loading = document.createElement("div");

    loading.className = "message bot-message loading-message";
    loading.textContent = "Жауабыңызды дайындап жатырмын...";

    if (chatMessages) {
        chatMessages.appendChild(loading);
        chatMessages.scrollTop = chatMessages.scrollHeight;
    }

    return loading;
}


/* ========================================
   МӘТІНДІ ДАУЫСҚА ДАЙЫНДАУ
======================================== */

function prepareSpeechText(text) {
    return String(text)
        .replace(/https?:\/\/\S+/g, " ")
        .replace(/\*\*/g, "")
        .replace(/[*_#`]/g, "")
        .replace(/\n+/g, ". ")
        .replace(/\s+/g, " ")
        .trim();
}

function splitTextForSpeech(text) {
    const cleanText = prepareSpeechText(text);

    if (!cleanText) return [];

    const sentences = cleanText.match(/[^.!?]+[.!?]?/g) || [cleanText];

    const chunks = [];
    let current = "";

    sentences.forEach(sentence => {
        const part = sentence.trim();
        if (!part) return;

        if ((current + " " + part).length > 1200) {
            if (current) chunks.push(current.trim());
            current = part;
        } else {
            current += " " + part;
        }
    });

    if (current.trim()) {
        chunks.push(current.trim());
    }

    return chunks;
}


/* ========================================
   БРАУЗЕР ДАУЫСТАРЫН ЖҮКТЕУ
======================================== */

function loadBrowserVoices() {
    if (!("speechSynthesis" in window)) return;

    browserVoices = window.speechSynthesis.getVoices();
}

if ("speechSynthesis" in window) {
    loadBrowserVoices();

    window.speechSynthesis.onvoiceschanged = loadBrowserVoices;
}


/* ========================================
   СӨЙЛЕУДІ ТОҚТАТУ
======================================== */

function stopSpeaking() {
    speechGeneration++;

    if (currentAudio) {
        const audio = currentAudio;
        currentAudio = null;

        audio.pause();
        audio.currentTime = 0;
    }

    if (currentAudioResolve) {
        const resolve = currentAudioResolve;
        currentAudioResolve = null;
        resolve();
    }

    if ("speechSynthesis" in window) {
        window.speechSynthesis.cancel();
    }

    isSpeaking = false;

    updateRobotAppearance();
}


/* ========================================
   GEMINI АУДИОСЫН ОЙНАТУ
======================================== */

function playAudio(audioBase64, mimeType, generation) {
    return new Promise((resolve, reject) => {

        if (generation !== speechGeneration) {
            resolve();
            return;
        }

        try {
            const binaryString = atob(audioBase64);
            const bytes = new Uint8Array(binaryString.length);

            for (let i = 0; i < binaryString.length; i++) {
                bytes[i] = binaryString.charCodeAt(i);
            }

            const blob = new Blob([bytes], {
                type: mimeType || "audio/wav"
            });

            const audioUrl = URL.createObjectURL(blob);
            const audio = new Audio(audioUrl);

            currentAudio = audio;

            let finished = false;

            function finish(error = null) {
                if (finished) return;

                finished = true;

                URL.revokeObjectURL(audioUrl);

                if (currentAudio === audio) {
                    currentAudio = null;
                }

                if (currentAudioResolve === resolveAudio) {
                    currentAudioResolve = null;
                }

                if (error) {
                    reject(error);
                } else {
                    resolve();
                }
            }

            function resolveAudio() {
                finish();
            }

            currentAudioResolve = resolveAudio;

            audio.onended = () => finish();

            audio.onerror = () => {
                finish(new Error("Аудионы ойнату мүмкін болмады."));
            };

            audio.play().catch(error => {
                finish(error);
            });

        } catch (error) {
            reject(error);
        }
    });
}


/* ========================================
   БРАУЗЕРДІҢ ҚАЗАҚША ДАУЫСЫ
======================================== */

function speakWithBrowser(text, generation) {
    return new Promise((resolve, reject) => {

        if (!("speechSynthesis" in window)) {
            reject(new Error("Браузерде дауыс функциясы жоқ."));
            return;
        }

        if (generation !== speechGeneration) {
            resolve();
            return;
        }

        const utterance = new SpeechSynthesisUtterance(
            prepareSpeechText(text)
        );

        utterance.lang = "kk-KZ";
        utterance.rate = 1;
        utterance.pitch = 1;
        utterance.volume = 1;

        loadBrowserVoices();

        const kazakhVoice = browserVoices.find(voice =>
            voice.lang.toLowerCase().startsWith("kk")
        );

        if (kazakhVoice) {
            utterance.voice = kazakhVoice;
        }

        let finished = false;

        function finish(error = null) {
            if (finished) return;

            finished = true;

            utterance.onend = null;
            utterance.onerror = null;

            if (error) {
                reject(error);
            } else {
                resolve();
            }
        }

        utterance.onend = () => finish();

        utterance.onerror = event => {

            if (
                event.error === "canceled" ||
                event.error === "interrupted"
            ) {
                finish();
            } else {
                finish(
                    new Error("Браузер дауысын ойнату мүмкін болмады.")
                );
            }
        };

        if (generation !== speechGeneration) {
            finish();
            return;
        }

        window.speechSynthesis.speak(utterance);
    });
}


/* ========================================
   НЕГІЗГІ ДАУЫС ФУНКЦИЯСЫ
======================================== */

async function speakText(text) {

    if (!text || !text.trim() || !robotVoiceEnabled) return;

    stopSpeaking();

    const generation = speechGeneration;
    const chunks = splitTextForSpeech(text);

    if (!chunks.length) return;

    isSpeaking = true;

    updateRobotAppearance();

    updateRobotBubble("Дауыстап оқып жатырмын...");

    if (voiceStatus) {
        voiceStatus.textContent = "🔊 Робот сөйлеп жатыр...";
    }

    let geminiWorked = true;

    try {

        // Gemini дауысын қолдану
        for (const chunk of chunks) {

            if (generation !== speechGeneration) return;

            const response = await fetch("/api/tts", {
                method: "POST",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({
                    text: chunk
                })
            });

            if (!response.ok) {
                throw new Error("Gemini дауысы қолжетімсіз.");
            }

            const data = await response.json();

            if (generation !== speechGeneration) return;

            if (!data.audioBase64) {
                throw new Error("Аудио дерегі келмеді.");
            }

            await playAudio(
                data.audioBase64,
                data.mimeType,
                generation
            );
        }

    } catch (error) {

        if (generation !== speechGeneration) return;

        geminiWorked = false;

        console.warn("Gemini қатесі:", error);

        updateRobotBubble(
            "Қосымша дауысқа ауысып жатырмын..."
        );

        if (voiceStatus) {
            voiceStatus.textContent =
                "Браузер дауысы іске қосылуда...";
        }

        // Gemini істемесе браузер дауысы
        try {

            if (currentAudio) {
                currentAudio.pause();
                currentAudio.currentTime = 0;
                currentAudio = null;
            }

            if (currentAudioResolve) {
                const resolve = currentAudioResolve;
                currentAudioResolve = null;
                resolve();
            }

            for (const chunk of chunks) {

                if (generation !== speechGeneration) return;

                await speakWithBrowser(chunk, generation);
            }

        } catch (browserError) {

            console.error("Браузер дауыс қатесі:", browserError);

            if (generation === speechGeneration) {

                if (voiceStatus) {
                    voiceStatus.textContent =
                        "Дауыс қатесі: " + browserError.message;
                }

                updateRobotBubble(
                    "Кешіріңіз, дауысты ойнату мүмкін болмады."
                );
            }
        }
    }

    if (generation === speechGeneration) {

        isSpeaking = false;
        updateRobotAppearance();

        if (geminiWorked) {

            updateRobotBubble(
                "Тыңдап болғаныңызға рақмет! Тағы сұрақ қоя аласыз."
            );

            if (voiceStatus) {
                voiceStatus.textContent = "Gemini дауысы аяқталды.";
            }

        } else {

            updateRobotBubble(
                "Жауабымды қосымша дауыс арқылы оқып бердім."
            );

            if (voiceStatus) {
                voiceStatus.textContent = "Браузер дауысы аяқталды.";
            }
        }
    }
}


/* ========================================
   РОБОТТЫ БАСҚАРУ
======================================== */

function toggleRobotVoice() {

    if (isSpeaking) {

        stopSpeaking();

        updateRobotBubble(
            "Сөйлеу тоқтатылды. Қайта тыңдау үшін мені басыңыз."
        );

        if (voiceStatus) {
            voiceStatus.textContent = "Робот тоқтатылды.";
        }

        return;
    }

    const textToRead = lastChatText || INTRO_TEXT;

    speakText(textToRead);
}

if (floatingRobotButton) {
    floatingRobotButton.addEventListener(
        "click",
        toggleRobotVoice
    );
}


/* ========================================
   СЕРВЕРГЕ СҰРАҚ ЖІБЕРУ
======================================== */

async function sendMessage(message) {

    const cleanMessage = message.trim();

    if (!cleanMessage || isProcessing) return;

    isProcessing = true;

    stopSpeaking();

    addMessage(cleanMessage, "user");

    if (messageInput) {
        messageInput.value = "";
    }

    if (sendButton) {
        sendButton.disabled = true;
    }

    const loading = showLoading();

    try {

        const response = await fetch("/api/chat", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                message: cleanMessage
            })
        });

        const data = await response.json();

        loading.remove();

        if (!response.ok) {
            throw new Error(
                data.error || "Серверден жауап алу мүмкін болмады."
            );
        }

        const answer =
            data.answer || "Кешіріңіз, жауап дайындалмады.";

        addMessage(answer, "bot");

        updateRobotBubble(
            "Жауап дайын! Тыңдау үшін роботты басыңыз."
        );

        if (voiceStatus) {
            voiceStatus.textContent = "Жауап дайын.";
        }

    } catch (error) {

        loading.remove();

        const errorMessage =
            error.message || "Сервермен байланыс жоқ.";

        addMessage(errorMessage, "bot");

        updateRobotBubble(
            "Сұраққа жауап алу кезінде қате орын алды."
        );

        console.error("Чат қатесі:", error);

    } finally {

        isProcessing = false;

        if (sendButton) {
            sendButton.disabled = false;
        }

        if (messageInput) {
            messageInput.focus();
        }
    }
}


/* ========================================
   ЧАТ ФОРМАСЫ
======================================== */

if (chatForm) {

    chatForm.addEventListener("submit", function(event) {

        event.preventDefault();

        const message = messageInput.value.trim();

        if (message) {
            sendMessage(message);
        }
    });
}


/* ========================================
   МИКРОФОН
======================================== */

const SpeechRecognition =
    window.SpeechRecognition ||
    window.webkitSpeechRecognition;

if (SpeechRecognition) {

    recognition = new SpeechRecognition();

    recognition.lang = "kk-KZ";
    recognition.continuous = false;
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;

    recognition.onstart = function() {

        isListening = true;

        if (voiceStatus) {
            voiceStatus.textContent =
                "🎤 Тыңдап жатырмын. Сөйлей беріңіз.";
        }

        if (micButton) {
            micButton.classList.add("active");
        }
    };

    recognition.onresult = function(event) {

        const transcript =
            event.results[0][0].transcript.trim();

        if (!transcript) return;

        if (messageInput) {
            messageInput.value = transcript;
        }

        sendMessage(transcript);
    };

    recognition.onerror = function(event) {

        console.error("Микрофон қатесі:", event.error);

        if (!voiceStatus) return;

        if (event.error === "not-allowed") {
            voiceStatus.textContent =
                "Микрофонға рұқсат беріңіз.";
        } else if (event.error === "no-speech") {
            voiceStatus.textContent =
                "Дауыс естілмеді. Қайта сөйлеп көріңіз.";
        } else {
            voiceStatus.textContent =
                "Дауыс тану кезінде қате шықты.";
        }
    };

    recognition.onend = function() {

        isListening = false;

        if (micButton) {
            micButton.classList.remove("active");
        }
    };

} else {

    if (voiceStatus) {
        voiceStatus.textContent =
            "Chrome немесе Edge браузерін қолданыңыз.";
    }

    if (micButton) {
        micButton.disabled = true;
    }
}


/* ========================================
   МИКРОФОН БАТЫРМАСЫ
======================================== */

if (micButton) {

    micButton.addEventListener("click", function() {

        if (!recognition) {
            alert("Бұл браузерде микрофон қолжетімсіз.");
            return;
        }

        if (isListening) {
            recognition.stop();
            return;
        }

        if (isProcessing) return;

        if (isSpeaking) {
            stopSpeaking();
        }

        try {
            recognition.start();
        } catch (error) {
            console.log("Микрофон іске қосылмады:", error);
        }
    });
}


/* ========================================
   ДАЙЫН СҰРАҚТАР
======================================== */

document.querySelectorAll(".ready-question").forEach(button => {

    button.addEventListener("click", function() {

        const question =
            button.dataset.question ||
            button.textContent.trim();

        if (messageInput) {
            messageInput.value = question;
        }

        sendMessage(question);
    });
});


/* ========================================
   ТЕСТ СҰРАҚТАРЫ
======================================== */

const quizQuestions = [

    {
        question: "Сыбайлас жемқорлық дегеніміз не?",
        answers: [
            "Қызметтік өкілеттікті жеке мақсатта пайдалану",
            "Қоғамдық жұмыстарға қатысу",
            "Заң талаптарын сақтау",
            "Азаматтарға көмек көрсету"
        ],
        correct: 0
    },

    {
        question: "Пара беру заң бойынша қалай қарастырылады?",
        answers: [
            "Қалыпты жағдай",
            "Құқық бұзушылық",
            "Қайырымдылық",
            "Міндетті төлем"
        ],
        correct: 1
    },

    {
        question: "Адалдық дегеніміз не?",
        answers: [
            "Өз пайдасын ғана ойлау",
            "Шындықты айту және әділ болу",
            "Ережені елемеу",
            "Жауапкершіліктен қашу"
        ],
        correct: 1
    },

    {
        question: "Сыбайлас жемқорлықтың алдын алу үшін не қажет?",
        answers: [
            "Заңды бұзу",
            "Жауапкершіліктен қашу",
            "Құқықтық сауаттылықты арттыру",
            "Әділетсіздікке жол беру"
        ],
        correct: 2
    },

    {
        question: "Қазақстанда сыбайлас жемқорлық туралы ақпарат алу үшін қай нөмірге хабарласуға болады?",
        answers: [
            "101",
            "103",
            "1424",
            "104"
        ],
        correct: 2
    },

    {
        question: "Мүдделер қақтығысы дегеніміз не?",
        answers: [
            "Жеке мүдде мен қызметтік міндеттердің қайшылығы",
            "Достар арасындағы әңгіме",
            "Спорттық жарыс",
            "Оқу тапсырмасы"
        ],
        correct: 0
    },

    {
        question: "Мемлекеттік қызметші қандай қағиданы ұстануы керек?",
        answers: [
            "Жеке пайда табуды",
            "Әділдік пен заңдылықты",
            "Таныстықты пайдалануды",
            "Жауапкершіліктен бас тартуды"
        ],
        correct: 1
    },

    {
        question: "Пара талап етілген жағдайда не істеу керек?",
        answers: [
            "Келісе салу",
            "Үндемей қалу",
            "Заңды жолмен тиісті органдарға хабарлау",
            "Ақша беру"
        ],
        correct: 2
    },

    {
        question: "Құқықтық сауаттылық не үшін қажет?",
        answers: [
            "Өз құқығың мен міндетіңді білу үшін",
            "Заңды елемеу үшін",
            "Жауапкершіліктен қашу үшін",
            "Басқаларды алдау үшін"
        ],
        correct: 0
    },

    {
        question: "Адал қоғамның негізі не?",
        answers: [
            "Таныстық",
            "Әділдік, сенім және жауапкершілік",
            "Жеке пайда",
            "Заңды бұзу"
        ],
        correct: 1
    }

];

let currentQuestion = 0;
let score = 0;

const quizContent = document.getElementById("quiz-content");
const quizResult = document.getElementById("quiz-result");


/* ========================================
   ТЕСТ СҰРАҒЫН ДАУЫСТАП ОҚУ
======================================== */

function speakCurrentQuestion() {

    if (!robotVoiceEnabled) return;

    const item = quizQuestions[currentQuestion];

    if (!item) return;

    const optionsText = item.answers
        .map((answer, index) =>
            `${index + 1}-нұсқа. ${answer}`
        )
        .join(". ");

    const fullText =
        `Сұрақ ${currentQuestion + 1}. ` +
        `${item.question}. Жауап нұсқалары. ${optionsText}`;

    speakText(fullText);
}


/* ========================================
   ТЕСТ СҰРАҒЫН КӨРСЕТУ
======================================== */

function showQuestion() {

    if (!quizContent) return;

    const item = quizQuestions[currentQuestion];

    if (!item) return;

    quizContent.innerHTML = `

        <p class="quiz-progress">
            ${currentQuestion + 1} / ${quizQuestions.length} сұрақ
        </p>

        <h3>${item.question}</h3>

        <div class="quiz-answers">

            ${item.answers.map((answer, index) => `

                <button
                    class="answer-option"
                    data-index="${index}"
                >
                    ${answer}
                </button>

            `).join("")}

        </div>
    `;

    document.querySelectorAll(".answer-option").forEach(button => {

        button.addEventListener("click", function() {

            checkAnswer(Number(button.dataset.index));

        });

    });

    if (quizSpeechEnabled && quizInView) {
        speakCurrentQuestion();
    }
}


/* ========================================
   ТЕСТ ЖАУАБЫН ТЕКСЕРУ
======================================== */

async function checkAnswer(selected) {

    const item = quizQuestions[currentQuestion];

    if (!item) return;

    const transition = ++quizTransition;

    const buttons = document.querySelectorAll(".answer-option");

    buttons.forEach((button, index) => {

        button.disabled = true;

        if (index === item.correct) {
            button.classList.add("correct");
        }

        if (index === selected && selected !== item.correct) {
            button.classList.add("incorrect");
        }

    });

    const isCorrect = selected === item.correct;

    if (isCorrect) {
        score++;
    }

    const correctAnswer = item.answers[item.correct];

    const feedback = isCorrect
        ? "Дұрыс жауап!"
        : `Бұл жауап дұрыс емес. Дұрыс жауап: ${correctAnswer}`;

    if (robotVoiceEnabled) {
        await speakText(feedback);
    }

    if (transition !== quizTransition) return;

    setTimeout(() => {

        if (transition !== quizTransition) return;

        currentQuestion++;

        if (currentQuestion < quizQuestions.length) {
            showQuestion();
        } else {
            showQuizResult();
        }

    }, 700);
}


/* ========================================
   ТЕСТ НӘТИЖЕСІ
======================================== */

function getResultText(result) {

    if (result >= 9) {
        return "Өте жақсы! Сіз тақырыпты жақсы меңгергенсіз.";
    }

    if (result >= 6) {
        return "Жақсы нәтиже! Біліміңізді одан әрі жетілдіріңіз.";
    }

    return "Тақырыпты қайта қарап, тестті тағы бір рет орындап көріңіз.";
}

function showQuizResult() {

    quizSpeechEnabled = false;

    if (quizContent) {
        quizContent.innerHTML = "";
    }

    const resultText = getResultText(score);

    if (!quizResult) return;

    quizResult.innerHTML = `

        <h3>Тест аяқталды!</h3>

        <p>Сіздің нәтижеңіз:</p>

        <div class="quiz-score">
            ${score} / ${quizQuestions.length}
        </div>

        <p>${resultText}</p>

        <button id="restart-quiz" class="main-button">
            Қайта тапсыру
        </button>
    `;

    const resultSpeech =
        `Тест аяқталды. Сіздің нәтижеңіз ${quizQuestions.length} сұрақтың ішінен ${score} дұрыс жауап. ${resultText}`;

    if (robotVoiceEnabled) {
        speakText(resultSpeech);
    }

    const restartButton =
        document.getElementById("restart-quiz");

    if (restartButton) {
        restartButton.addEventListener("click", restartQuiz);
    }
}


/* ========================================
   ТЕСТТІ ҚАЙТА БАСТАУ
======================================== */

function restartQuiz() {

    stopSpeaking();

    quizTransition++;

    currentQuestion = 0;
    score = 0;

    quizStarted = true;
    quizSpeechEnabled = true;

    if (quizResult) {
        quizResult.innerHTML = "";
    }

    showQuestion();
}


/* ========================================
   ТЕСТ БӨЛІМІНЕ КІРУ
======================================== */

if (quizContent) {

    const quizSection = document.getElementById("quiz");

    if (quizSection) {

        const quizObserver = new IntersectionObserver(entries => {

            entries.forEach(entry => {

                quizInView = entry.isIntersecting;

                if (
                    quizInView &&
                    quizSpeechEnabled &&
                    !quizStarted
                ) {

                    quizStarted = true;

                    speakCurrentQuestion();
                }

            });

        }, {
            threshold: 0.35
        });

        quizObserver.observe(quizSection);
    }
}


/* ========================================
   САЙТТЫ ІСКЕ ҚОСУ
======================================== */

updateRobotAppearance();

showQuestion();

window.addEventListener("load", function() {

    updateRobotBubble(
        "Сәлеметсіз бе! Мен АДАЛ ТАҢДАУ виртуалды көмекшісімін. Сайт туралы ақпарат беруге дайынмын."
    );

    // 3 секундтық кідіріс алынып тасталды.
    // Браузер рұқсат берсе, таныстыру бірден басталады.
    if (robotVoiceEnabled && !introPlayed) {

        introPlayed = true;

        speakText(INTRO_TEXT);
    }

    quizSpeechEnabled = true;

});
