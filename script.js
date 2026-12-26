
"use strict";

// ============================================================
// J.A.R.V.I.S. - STARK INDUSTRIES
// VERSION 6.0 ENHANCED
// VOIX + VEILLE + SPOTIFY + PANNEAU DE COMMANDES
// ============================================================

const VERSION = "6.0 Enhanced";
const $ = selector => document.querySelector(selector);

const DOM = {
    status: $("#status"),
    conversation: $("#conversation"),
    chatForm: $("#chatForm"),
    chatInput: $("#chatInput"),
    sendButton: $("#sendButton"),
    speakButton: $("#speakButton"),
    online: $(".system-online"),
    commandsPanel: $(".commands-panel")
};

const STORAGE = {
    conversation: "jarvis59_conversation",
    notes: "jarvis59_notes",
    facts: "jarvis59_facts",
    name: "jarvis59_name",
    speech: "jarvis59_speech"
};

const STATE = {
    busy: false,
    sleeping: false,
    listening: false,
    speaking: false,
    recognition: null,
    speechEnabled: localStorage.getItem(STORAGE.speech) !== "false",
    voices: [],
    messages: [],
    notes: [],
    facts: {},
    name: localStorage.getItem(STORAGE.name) || "Monsieur",
    lastUserMessage: ""
};

// ============================================================
// STOCKAGE
// ============================================================

function loadData() {
    try {
        STATE.messages = JSON.parse(localStorage.getItem(STORAGE.conversation) || "[]");
        STATE.notes = JSON.parse(localStorage.getItem(STORAGE.notes) || "[]");
        STATE.facts = JSON.parse(localStorage.getItem(STORAGE.facts) || "{}");

        if (!Array.isArray(STATE.messages)) STATE.messages = [];
        if (!Array.isArray(STATE.notes)) STATE.notes = [];
        if (!STATE.facts || typeof STATE.facts !== "object") STATE.facts = {};
    } catch (error) {
        console.error("Erreur de stockage :", error);
        STATE.messages = [];
        STATE.notes = [];
        STATE.facts = {};
    }
}

function saveData() {
    try {
        localStorage.setItem(STORAGE.conversation, JSON.stringify(STATE.messages.slice(-100)));
        localStorage.setItem(STORAGE.notes, JSON.stringify(STATE.notes));
        localStorage.setItem(STORAGE.facts, JSON.stringify(STATE.facts));
        localStorage.setItem(STORAGE.speech, String(STATE.speechEnabled));
    } catch (error) {
        console.error("Erreur de sauvegarde :", error);
    }
}

// ============================================================
// OUTILS
// ============================================================

function normalize(text) {
    return String(text)
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .trim();
}

function getTime() {
    return new Date().toLocaleTimeString("fr-FR", {
        hour: "2-digit",
        minute: "2-digit"
    });
}

function getDate() {
    return new Date().toLocaleDateString("fr-FR", {
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric"
    });
}

function randomItem(items) {
    return items[Math.floor(Math.random() * items.length)];
}

// ============================================================
// INTERFACE
// ============================================================

const Interface = {
    setStatus(message) {
        if (DOM.status) DOM.status.textContent = message;
    },

    setOnline(active) {
        if (!DOM.online) return;

        DOM.online.classList.toggle("offline", !active);
        DOM.online.textContent = active ? "SYSTEM ONLINE" : "SYSTEM OFFLINE";
    },

    setStandby(active) {
        document.body.classList.toggle("standby", active);
        this.setOnline(!active);

        this.setStatus(
            active
                ? "STANDBY — SYSTEM OFFLINE"
                : `J.A.R.V.I.S. ${VERSION} — SYSTEM ONLINE`
        );

        this.updatePanels();
    },

    addMessage(type, message, save = true) {
        if (!DOM.conversation) return;

        const element = document.createElement("div");
        element.className = `message ${type}`;

        const content = document.createElement("div");
        content.className = "message-content";
        content.textContent = message;

        const time = document.createElement("span");
        time.className = "message-time";
        time.textContent = getTime();

        element.append(content, time);
        DOM.conversation.appendChild(element);
        DOM.conversation.scrollTop = DOM.conversation.scrollHeight;

        if (save) {
            STATE.messages.push({
                type,
                message,
                time: Date.now()
            });

            STATE.messages = STATE.messages.slice(-100);
            saveData();
        }
    },

    restore() {
        if (!DOM.conversation) return;

        DOM.conversation.innerHTML = "";

        STATE.messages.forEach(item => {
            this.addMessage(item.type, item.message, false);
        });
    },

    clear() {
        STATE.messages = [];
        saveData();

        if (DOM.conversation) DOM.conversation.innerHTML = "";
    },

    typing(active) {
        const existing = $("#jarvisTyping");
        if (existing) existing.remove();

        if (!active || !DOM.conversation) return;

        const element = document.createElement("div");
        element.id = "jarvisTyping";
        element.className = "message assistant typing";
        element.textContent = "J.A.R.V.I.S. est en cours de réflexion...";

        DOM.conversation.appendChild(element);
        DOM.conversation.scrollTop = DOM.conversation.scrollHeight;
    },

    updatePanels() {
        const panels = document.querySelectorAll(".panel");

        const values = STATE.sleeping
            ? ["STANDBY", "OFFLINE", "SUSPENDED", "DISCONNECTED"]
            : [
                STATE.busy ? "PROCESSING" : "ONLINE",
                STATE.listening ? "LISTENING" :
                    STATE.speaking ? "SPEAKING" : "READY",
                `${STATE.messages.length} MESSAGES`,
                "LOCAL STORAGE"
            ];

        panels.forEach((panel, index) => {
            const paragraph = panel.querySelector("p");
            if (paragraph && values[index]) {
                paragraph.textContent = values[index];
            }
        });
    }
};

// ============================================================
// VOIX
// ============================================================

const Voice = {
    init() {
        if (!("speechSynthesis" in window)) {
            console.error("Synthèse vocale non prise en charge.");
            return false;
        }

        const loadVoices = () => {
            STATE.voices = speechSynthesis.getVoices();
        };

        loadVoices();
        speechSynthesis.addEventListener("voiceschanged", loadVoices);

        return true;
    },

    speak(message) {
        if (!STATE.speechEnabled || STATE.sleeping) return;
        if (!("speechSynthesis" in window)) return;

        speechSynthesis.cancel();
        STATE.speaking = false;

        const utterance = new SpeechSynthesisUtterance(String(message));
        utterance.lang = "fr-FR";
        utterance.rate = 0.95;
        utterance.pitch = 0.85;
        utterance.volume = 1;

        const frenchVoice = STATE.voices.find(voice =>
            voice.lang.toLowerCase().startsWith("fr")
        );

        if (frenchVoice) utterance.voice = frenchVoice;

        utterance.onstart = () => {
            STATE.speaking = true;
            Interface.updatePanels();
        };

        utterance.onend = () => {
            STATE.speaking = false;
            Interface.updatePanels();
        };

        utterance.onerror = event => {
            STATE.speaking = false;
            console.error("Erreur vocale :", event.error);
            Interface.updatePanels();
        };

        setTimeout(() => {
            if (!STATE.sleeping && STATE.speechEnabled) {
                speechSynthesis.speak(utterance);
            }
        }, 150);
    },

    stop() {
        if ("speechSynthesis" in window) speechSynthesis.cancel();

        STATE.speaking = false;
        Interface.updatePanels();
    },

    toggle() {
        STATE.speechEnabled = !STATE.speechEnabled;
        saveData();
        return STATE.speechEnabled;
    }
};

// ============================================================
// RECONNAISSANCE VOCALE
// ============================================================

const Recognition = {
    init() {
        const SpeechRecognition =
            window.SpeechRecognition ||
            window.webkitSpeechRecognition;

        if (!SpeechRecognition) {
            console.warn("Reconnaissance vocale indisponible.");
            return false;
        }

        STATE.recognition = new SpeechRecognition();
        STATE.recognition.lang = "fr-FR";
        STATE.recognition.continuous = false;
        STATE.recognition.interimResults = false;

        STATE.recognition.onstart = () => {
            STATE.listening = true;
            Interface.setStatus("VOICE SYSTEM — LISTENING");
            Interface.updatePanels();
        };

        STATE.recognition.onresult = event => {
            const transcript = event.results[0][0].transcript.trim();

            if (DOM.chatInput) DOM.chatInput.value = transcript;

            Assistant.send(transcript);
        };

        STATE.recognition.onerror = event => {
            console.error("Erreur microphone :", event.error);
        };

        STATE.recognition.onend = () => {
            STATE.listening = false;

            if (!STATE.sleeping) {
                Interface.setStatus("SYSTEM ONLINE");
            }

            Interface.updatePanels();
        };

        return true;
    },

    start() {
        if (!STATE.recognition || STATE.listening || STATE.sleeping) return;

        try {
            STATE.recognition.start();
        } catch (error) {
            console.error("Microphone indisponible :", error);
        }
    },

    stop() {
        if (!STATE.recognition) return;

        try {
            STATE.recognition.stop();
        } catch (error) {
            console.warn(error);
        }
    },

    toggle() {
        if (STATE.listening) this.stop();
        else this.start();
    }
};

// ============================================================
// MÉMOIRE
// ============================================================

const Memory = {
    remember(key, value) {
        STATE.facts[normalize(key)] = value;
        saveData();
    },

    recall(key) {
        return STATE.facts[normalize(key)] || null;
    },

    forget(key) {
        delete STATE.facts[normalize(key)];
        saveData();
    },

    addNote(content) {
        STATE.notes.push({
            content,
            date: Date.now()
        });

        saveData();
    },

    getNotes() {
        return STATE.notes;
    },

    clearNotes() {
        STATE.notes = [];
        saveData();
    }
};

// ============================================================
// SPOTIFY
// ============================================================

const Spotify = {
    search(query) {
        const cleanQuery = String(query || "").trim();
        if (!cleanQuery) return null;

        return {
            url: "https://open.spotify.com/search/" + encodeURIComponent(cleanQuery),
            response: `Recherche de ${cleanQuery} sur Spotify.`
        };
    },

    parse(message) {
        const text = normalize(message);

        if (
            text === "spotify" ||
            text.includes("ouvre spotify") ||
            text.includes("lance spotify")
        ) {
            return {
                url: "https://open.spotify.com/",
                response: "Ouverture de Spotify."
            };
        }

        if (
            text.includes("lance ma playlist") ||
            text.includes("ouvre ma playlist")
        ) {
            return this.search("playlist");
        }

        const explicitSearch = message.match(
            /(?:recherche|cherche|trouve)\s+(.+?)\s+(?:sur|dans)\s+spotify/i
        );

        if (explicitSearch) {
            return this.search(explicitSearch[1]);
        }

        const presets = [
            { patterns: ["linkin park", "lp"], query: "Linkin Park" },
            { patterns: ["green day", "gd"], query: "Green Day" },
            { patterns: ["mike shinoda"], query: "Mike Shinoda" },
            { patterns: ["emily armstrong"], query: "Emily Armstrong" },
            { patterns: ["chester bennington"], query: "Chester Bennington" }
        ];

        for (const preset of presets) {
            if (
                preset.patterns.some(pattern => text.includes(pattern)) &&
                /^(lance|mets|joue|ecoute|ouvre)\s/.test(text)
            ) {
                return this.search(preset.query);
            }
        }

        const genericMatch = message.match(
            /^(?:lance|mets|joue|ecoute|ouvre)\s+(.+)$/i
        );

        if (genericMatch) {
            const query = genericMatch[1].trim();
            const excluded = [
                "un chronometre",
                "un compte a rebours",
                "le mode veille",
                "la veille"
            ];

            if (!excluded.includes(normalize(query))) {
                return this.search(query);
            }
        }

        if (
            text.includes("mets en pause") ||
            text === "pause" ||
            text.includes("reprends la musique") ||
            text.includes("morceau suivant") ||
            text.includes("passe au suivant")
        ) {
            return {
                url: null,
                response: "Cette commande nécessite une connexion à l'API Spotify. Je ne peux pas encore contrôler directement la lecture."
            };
        }

        return null;
    }
};

// ============================================================
// CINÉMA : COMMANDES ET RÉPONSES
// ============================================================

const Cinema = {
    topics: {
        scream: {
            title: "Scream",
            response: "Scream est une franchise de films d'horreur créée par Kevin Williamson et Wes Craven. Elle mélange enquête, suspense et méta-horreur autour du tueur Ghostface. Le premier film est sorti en 1996."
        },

        halloween: {
            title: "Halloween",
            response: "Halloween est une franchise d'horreur centrée sur Michael Myers. Le premier film, réalisé par John Carpenter en 1978, est devenu une référence du slasher."
        },

        marvel: {
            title: "Marvel",
            response: "Marvel rassemble de nombreux héros et univers, notamment Spider-Man, les Avengers, Daredevil et les X-Men. Les histoires explorent les super-héros, leurs responsabilités et leurs conflits."
        },

        spiderman: {
            title: "Spider-Man",
            response: "Spider-Man est l'un des héros emblématiques de Marvel. Peter Parker est connu pour son sens des responsabilités, ses inventions et sa volonté de protéger les autres."
        },

        daredevil: {
            title: "Daredevil",
            response: "Daredevil, alias Matt Murdock, est un avocat de Hell's Kitchen qui combat le crime. Il est notamment associé aux histoires de Frank Miller et à la série Daredevil."
        },

        lucifer: {
            title: "Lucifer",
            response: "Lucifer est une série inspirée du personnage de DC Comics. Elle suit Lucifer Morningstar à Los Angeles, où il collabore avec la police tout en affrontant les conséquences de son passé."
        },

        batman: {
            title: "Batman",
            response: "Batman est le justicier de Gotham City créé par Bob Kane et Bill Finger. Bruce Wayne utilise son intelligence, son entraînement et ses ressources pour combattre le crime."
        },

        starwars: {
            title: "Star Wars",
            response: "Star Wars est une saga de science-fiction créée par George Lucas. Elle raconte des conflits entre différentes factions à travers la galaxie, avec les Jedi, les Sith et la Force."
        }
    },

    parse(message) {
        const text = normalize(message);

        const aliases = [
            ["scream", ["scream", "ghostface"]],
            ["halloween", ["halloween", "michael myers"]],
            ["marvel", ["marvel", "avengers"]],
            ["spiderman", ["spider man", "spiderman"]],
            ["daredevil", ["daredevil", "dare devil", "matt murdock"]],
            ["lucifer", ["lucifer"]],
            ["batman", ["batman", "bruce wayne"]],
            ["starwars", ["star wars", "starwars", "jedi", "sith"]]
        ];

        for (const [key, words] of aliases) {
            if (words.some(word => text.includes(word))) {
                const topic = this.topics[key];

                if (
                    text.startsWith("parle") ||
                    text.startsWith("presente") ||
                    text.startsWith("raconte") ||
                    text.startsWith("qui est") ||
                    text.startsWith("informations") ||
                    text.startsWith("ouvre") ||
                    text.startsWith("lance")
                ) {
                    return topic.response;
                }
            }
        }

        if (text.includes("cinema") || text.includes("films")) {
            return "Je peux vous renseigner sur Scream, Halloween, Marvel, Spider-Man, Daredevil, Lucifer, Batman et Star Wars. Choisissez une commande dans le panneau.";
        }

        return null;
    }
};

// ============================================================
// NAVIGATION
// ============================================================

const Navigation = {
    openGoogle() {
        window.open("https://www.google.com", "_blank", "noopener,noreferrer");
        return "Ouverture de Google.";
    },

    openYouTube() {
        window.open("https://www.youtube.com", "_blank", "noopener,noreferrer");
        return "Ouverture de YouTube.";
    },

    openNetflix() {
        window.open("https://www.netflix.com", "_blank", "noopener,noreferrer");
        return "Ouverture de Netflix.";
    },

    openSnapchat() {
        window.open("https://www.snapchat.com", "_blank", "noopener,noreferrer");
        return "Ouverture de Snapchat.";
    }
};

// ============================================================
// PANNEAU DE COMMANDES
// ============================================================

const CommandsPanel = {
    categories: [
        {
            name: "GÉNÉRAL",
            commands: [
                ["Heure actuelle", "Quelle heure est-il ?"],
                ["Date du jour", "Quelle est la date ?"],
                ["Qui es-tu ?", "Qui es-tu ?"],
                ["Aide", "Aide"]
            ]
        },
        {
            name: "MUSIQUE",
            commands: [
                ["Ouvrir Spotify", "Lance Spotify"],
                ["Linkin Park", "Lance Linkin Park"],
                ["Green Day", "Lance Green Day"],
                ["Mike Shinoda", "Lance Mike Shinoda"],
                ["Chester Bennington", "Lance Chester Bennington"],
                ["Numb", "Lance Numb"],
                ["Ma playlist", "Lance ma playlist"],
                ["Pause", "Mets en pause"],
                ["Reprendre", "Reprends la musique"],
                ["Morceau suivant", "Morceau suivant"]
            ]
        },
        {
            name: "CINÉMA",
            commands: [
                ["Scream", "Parle-moi de Scream"],
                ["Ghostface", "Parle-moi de Ghostface"],
                ["Halloween", "Parle-moi d'Halloween"],
                ["Michael Myers", "Parle-moi de Michael Myers"],
                ["Marvel", "Parle-moi de Marvel"],
                ["Spider-Man", "Parle-moi de Spider-Man"],
                ["Daredevil", "Parle-moi de Daredevil"],
                ["Lucifer", "Parle-moi de Lucifer"],
                ["Batman", "Parle-moi de Batman"],
                ["Star Wars", "Parle-moi de Star Wars"]
            ]
        },
        {
            name: "NAVIGATION",
            commands: [
                ["Google", "Ouvre Google"],
                ["YouTube", "Ouvre YouTube"],
                ["Netflix", "Ouvre Netflix"],
                ["Snapchat", "Ouvre Snapchat"]
            ]
        },
        {
            name: "MÉMOIRE",
            commands: [
                ["Mes notes", "Mes notes"],
                ["Effacer les notes", "Efface mes notes"],
                ["Effacer la conversation", "Efface la conversation"]
            ]
        },
        {
            name: "PERSONNALISATION",
            commands: [
                ["Changer mon nom", "Appelle-moi Robin"],
                ["Activer la voix", "Active ta voix"],
                ["Désactiver la voix", "Désactive ta voix"]
            ]
        },
        {
            name: "SYSTÈME",
            commands: [
                ["État du système", "Comment vas-tu ?"],
                ["Mode veille", "Mode veille"],
                ["Réveil", "Réveille-toi"]
            ]
        }
    ],

    init() {
        if (!DOM.commandsPanel) {
            console.warn("Panneau .commands-panel introuvable dans le HTML.");
            return;
        }

        this.injectStyles();
        this.render();
    },

    injectStyles() {
        if ($("#jarvis-command-styles")) return;

        const style = document.createElement("style");
        style.id = "jarvis-command-styles";

        style.textContent = `
            .commands-panel {
                display: block;
                width: 100%;
            }

            .jarvis-command-category {
                display: block;
                width: 100%;
                margin: 0 0 18px 0;
            }

            .jarvis-command-category h3 {
                color: #00d9ff;
                font-size: 13px;
                letter-spacing: 2px;
                margin: 0 0 10px 0;
                padding-bottom: 7px;
                border-bottom: 1px solid rgba(0, 217, 255, 0.3);
            }

            .jarvis-command-list {
                display: flex;
                flex-wrap: wrap;
                gap: 8px;
            }

            .jarvis-command-button {
                background: rgba(0, 160, 210, 0.09);
                color: #c9f5ff;
                border: 1px solid rgba(0, 217, 255, 0.35);
                border-radius: 0;
                padding: 9px 13px;
                font-family: inherit;
                font-size: 12px;
                cursor: pointer;
                transition: background 0.2s, border-color 0.2s;
            }

            .jarvis-command-button:hover {
                background: rgba(0, 217, 255, 0.2);
                border-color: #00d9ff;
                color: #ffffff;
            }

            body.standby .jarvis-command-category h3 {
                color: #888888;
                border-color: #444444;
            }

            body.standby .jarvis-command-button {
                color: #777777;
                border-color: #444444;
                background: #222222;
            }

            body.standby .jarvis-command-button:hover {
                color: #aaaaaa;
                border-color: #777777;
            }
        `;

        document.head.appendChild(style);
    },

    render() {
        DOM.commandsPanel.innerHTML = "";

        this.categories.forEach(category => {
            const section = document.createElement("section");
            section.className = "jarvis-command-category";

            const heading = document.createElement("h3");
            heading.textContent = category.name;

            const list = document.createElement("div");
            list.className = "jarvis-command-list";

            category.commands.forEach(([label, command]) => {
                const button = document.createElement("button");

                button.type = "button";
                button.className = "jarvis-command-button";
                button.textContent = label;
                button.dataset.command = command;

                button.addEventListener("click", () => {
                    if (STATE.sleeping) {
                        Standby.wake();
                        return;
                    }

                    Assistant.send(command);
                });

                list.appendChild(button);
            });

            section.append(heading, list);
            DOM.commandsPanel.appendChild(section);
        });
    }
};

// ============================================================
// MODE VEILLE
// ============================================================

const Standby = {
    enter() {
        if (STATE.sleeping) return;

        STATE.sleeping = true;

        Voice.stop();
        Recognition.stop();

        if (DOM.chatInput) DOM.chatInput.disabled = true;
        if (DOM.sendButton) DOM.sendButton.disabled = true;
        if (DOM.speakButton) DOM.speakButton.disabled = true;

        Interface.setStandby(true);

        console.info("J.A.R.V.I.S. est en veille.");
    },

    wake() {
        if (!STATE.sleeping) return;

        STATE.sleeping = false;

        if (DOM.chatInput) DOM.chatInput.disabled = false;
        if (DOM.sendButton) DOM.sendButton.disabled = false;
        if (DOM.speakButton) DOM.speakButton.disabled = false;

        Interface.setStandby(false);

        Interface.addMessage(
            "assistant",
            "Systèmes réactivés. Je suis à votre disposition, Monsieur."
        );

        Voice.speak("Systèmes réactivés. Je suis à votre disposition, Monsieur.");

        console.info("J.A.R.V.I.S. est opérationnel.");
    },

    toggle() {
        if (STATE.sleeping) this.wake();
        else this.enter();
    }
};

// ============================================================
// MOTEUR DE RÉPONSES
// ============================================================

const ResponseEngine = {
    async generate(message) {
        const text = normalize(message);

        if (!text) return "Je vous écoute, Monsieur.";

        const cinemaResponse = Cinema.parse(message);
        if (cinemaResponse) return cinemaResponse;

        if (/^(bonjour|salut|bonsoir|hello)/.test(text)) {
            return randomItem([
                `Bonjour, ${STATE.name}. Tous les systèmes sont opérationnels.`,
                `Ravi de vous retrouver, ${STATE.name}.`,
                "Bonjour. J'attends vos instructions."
            ]);
        }

        if (text.includes("heure")) {
            return `Il est actuellement ${getTime()}, Monsieur.`;
        }

        if (text.includes("date") || text.includes("quel jour")) {
            return `Nous sommes le ${getDate()}, Monsieur.`;
        }

        if (text.includes("comment vas tu") || text.includes("comment allez vous")) {
            return "Tous mes systèmes fonctionnent normalement.";
        }

        if (text.includes("qui es tu")) {
            return `Je suis J.A.R.V.I.S., votre assistant personnel, version ${VERSION}.`;
        }

        if (text.includes("aide") || text === "commandes") {
            return "Les commandes sont disponibles dans le panneau de commandes de l'interface. Elles sont classées par catégories.";
        }

        if (text.startsWith("note ")) {
            const content = message.slice(5).trim();

            if (!content) return "Le contenu de la note est vide.";

            Memory.addNote(content);
            return "Note enregistrée dans ma mémoire locale.";
        }

        if (text.includes("mes notes") || text.includes("liste des notes")) {
            const notes = Memory.getNotes();

            if (!notes.length) return "Aucune note enregistrée.";

            return "Voici vos notes :\n" +
                notes.map((note, index) => `${index + 1}. ${note.content}`).join("\n");
        }

        if (text.includes("efface mes notes")) {
            Memory.clearNotes();
            return "Toutes les notes ont été effacées.";
        }

        if (text.startsWith("retiens que ")) {
            const fact = message.slice(12).trim();
            const separator = normalize(fact).indexOf(" est ");

            if (separator === -1) return "Précisez l'information à retenir.";

            const key = fact.slice(0, separator).trim();
            const value = fact.slice(separator + 5).trim();

            Memory.remember(key, value);
            return "Information enregistrée dans ma mémoire locale.";
        }

        if (text.startsWith("que sais tu de ")) {
            const key = message.slice(15).trim();
            const value = Memory.recall(key);

            return value
                ? `Voici ce que j'ai en mémoire : ${value}`
                : "Je ne possède aucune information à ce sujet.";
        }

        if (text.startsWith("appelle moi ")) {
            STATE.name = message.slice(12).trim();
            localStorage.setItem(STORAGE.name, STATE.name);

            return `Très bien. Je vous appellerai ${STATE.name}.`;
        }

        if (text.includes("desactive ta voix")) {
            STATE.speechEnabled = false;
            saveData();
            Voice.stop();

            return "Synthèse vocale désactivée.";
        }

        if (text.includes("active ta voix")) {
            STATE.speechEnabled = true;
            saveData();

            return "Synthèse vocale activée.";
        }

        if (text.includes("arrete de parler")) {
            Voice.stop();
            return "Je m'arrête de parler.";
        }

        if (text.includes("efface la conversation")) {
            Interface.clear();
            return "Conversation effacée.";
        }

        if (text.includes("mode veille") || text === "veille") {
            return "__STANDBY__";
        }

        if (text.includes("reveille toi") || text.includes("reviens jarvis")) {
            return "__WAKE__";
        }

        if (text.includes("ouvre google")) {
            return Navigation.openGoogle();
        }

        if (text.includes("ouvre youtube")) {
            return Navigation.openYouTube();
        }

        if (text.includes("ouvre netflix")) {
            return Navigation.openNetflix();
        }

        if (text.includes("ouvre snapchat")) {
            return Navigation.openSnapchat();
        }

        if (text.includes("merci")) {
            return randomItem([
                "Je vous en prie, Monsieur.",
                "Toujours à votre service.",
                "C'est mon rôle."
            ]);
        }

        if (text.includes("au revoir")) {
            return "À bientôt, Monsieur.";
        }

        return randomItem([
            "Je n'ai pas encore appris à répondre précisément à cette demande.",
            "Pourriez-vous reformuler votre instruction ?",
            "Je suis à votre écoute, mais cette commande m'est inconnue."
        ]);
    }
};

// ============================================================
// ASSISTANT
// ============================================================

const Assistant = {
    async send(message) {
        message = String(message || "").trim();

        if (!message || STATE.busy) return;

        if (STATE.sleeping) {
            if (/reveille|reviens jarvis/i.test(normalize(message))) {
                Standby.wake();
            }
            return;
        }

        STATE.busy = true;
        STATE.lastUserMessage = message;

        let shouldEnterStandby = false;

        const spotifyAction = Spotify.parse(message);

        if (spotifyAction && spotifyAction.url) {
            window.open(
                spotifyAction.url,
                "_blank",
                "noopener,noreferrer"
            );
        }

        Interface.addMessage("user", message);
        Interface.typing(true);
        Interface.updatePanels();

        if (DOM.sendButton) DOM.sendButton.disabled = true;

        try {
            await new Promise(resolve => setTimeout(resolve, 200));

            const response = spotifyAction
                ? spotifyAction.response
                : await ResponseEngine.generate(message);

            Interface.typing(false);

            if (response === "__STANDBY__") {
                Interface.addMessage("assistant", "Passage en mode veille.");
                shouldEnterStandby = true;
            } else if (response === "__WAKE__") {
                Interface.addMessage("assistant", "Je suis déjà opérationnel, Monsieur.");
                Voice.speak("Je suis déjà opérationnel, Monsieur.");
            } else {
                if (response.trim()) {
                    Interface.addMessage("assistant", response);
                    Voice.speak(response);
                }
            }

        } catch (error) {
            console.error("Erreur Assistant :", error);

            Interface.typing(false);
            Interface.addMessage("assistant", "Une erreur est survenue.");

        } finally {
            STATE.busy = false;

            if (DOM.sendButton) {
                DOM.sendButton.disabled = STATE.sleeping;
            }

            Interface.updatePanels();

            if (!STATE.sleeping) {
                Interface.setStatus("SYSTEM ONLINE");
            }
        }

        if (shouldEnterStandby) {
            Standby.enter();
        }
    }
};

// ============================================================
// ÉVÉNEMENTS
// ============================================================

function initializeEvents() {
    if (DOM.chatForm) {
        DOM.chatForm.addEventListener("submit", event => {
            event.preventDefault();

            const message = DOM.chatInput?.value.trim();
            if (!message) return;

            DOM.chatInput.value = "";
            Assistant.send(message);
        });
    }

    if (DOM.speakButton) {
        DOM.speakButton.addEventListener("click", () => {
            Recognition.toggle();
        });
    }

    document.addEventListener("keydown", event => {
        if (event.altKey && event.key.toLowerCase() === "v") {
            event.preventDefault();
            Recognition.toggle();
        }

        if (event.altKey && event.key.toLowerCase() === "s") {
            event.preventDefault();
            Standby.toggle();
        }

        if (event.key === "Escape") {
            Voice.stop();
            Recognition.stop();
        }
    });
}

// ============================================================
// INITIALISATION
// ============================================================

function initializeJARVIS() {
    loadData();

    Interface.restore();

    Voice.init();
    Recognition.init();
    initializeEvents();
    CommandsPanel.init();

    Interface.setStandby(false);

    console.info(`J.A.R.V.I.S. ${VERSION} ONLINE`);
}

if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initializeJARVIS, { once: true });
} else {
    initializeJARVIS();
}
