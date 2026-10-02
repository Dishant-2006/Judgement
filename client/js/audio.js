/**
 * Enhanced Audio Controller using Web Audio API.
 * Provides procedurally synthesized ambient background music and sound effects.
 * Requires zero external audio files, works seamlessly across all devices,
 * supports granular volume/mute settings, and handles browser autoplay restrictions.
 */

class SoundManager {
  constructor() {
    this.audioCtx = null;
    this.musicGain = null;
    this.sfxGain = null;
    this.musicTimer = null;
    this.currentMusicChordIndex = 0;
    this.isMusicPlaying = false;
    this.isUnlocked = false;

    // Load saved settings or defaults
    const savedSettings = this.loadSettings();
    this.musicEnabled = savedSettings.musicEnabled ?? true;
    this.sfxEnabled = savedSettings.sfxEnabled ?? true;
    this.musicVolume = savedSettings.musicVolume ?? 0.35;
    this.sfxVolume = savedSettings.sfxVolume ?? 0.7;
    this.animationsEnabled = savedSettings.animationsEnabled ?? true;

    // State tracking to prevent duplicate sound triggers on repeated Socket.IO broadcasts
    this.lastState = {
      roundPhase: null,
      gamePhase: null,
      currentBidderId: null,
      currentPlayerId: null,
      roundNumber: null,
      scoreHash: null,
    };

    // Global interaction listeners to unlock AudioContext
    this.setupAutoplayUnlock();
  }

  loadSettings() {
    try {
      const raw = localStorage.getItem("judgement_audio_settings");
      if (raw) return JSON.parse(raw);
    } catch (e) {}
    // Fallback for legacy key
    const legacyMuted = localStorage.getItem("judgement_muted") === "true";
    return {
      musicEnabled: !legacyMuted,
      sfxEnabled: !legacyMuted,
      musicVolume: 0.35,
      sfxVolume: 0.7,
      animationsEnabled: true,
    };
  }

  saveSettings() {
    try {
      const settings = {
        musicEnabled: this.musicEnabled,
        sfxEnabled: this.sfxEnabled,
        musicVolume: this.musicVolume,
        sfxVolume: this.sfxVolume,
        animationsEnabled: this.animationsEnabled,
      };
      localStorage.setItem("judgement_audio_settings", JSON.stringify(settings));
    } catch (e) {}
  }

  init() {
    if (!this.audioCtx && (window.AudioContext || window.webkitAudioContext)) {
      const AudioCtxClass = window.AudioContext || window.webkitAudioContext;
      this.audioCtx = new AudioCtxClass();

      // Master FX gain
      this.sfxGain = this.audioCtx.createGain();
      this.sfxGain.gain.setValueAtTime(
        this.sfxEnabled ? this.sfxVolume : 0,
        this.audioCtx.currentTime
      );
      this.sfxGain.connect(this.audioCtx.destination);

      // Master Music gain
      this.musicGain = this.audioCtx.createGain();
      this.musicGain.gain.setValueAtTime(
        this.musicEnabled ? this.musicVolume : 0,
        this.audioCtx.currentTime
      );
      this.musicGain.connect(this.audioCtx.destination);
    }
  }

  setupAutoplayUnlock() {
    const unlock = () => {
      this.init();
      if (this.audioCtx && this.audioCtx.state === "suspended") {
        this.audioCtx.resume().then(() => {
          this.isUnlocked = true;
          this.updateAudioUnlockPrompt(false);
          if (this.musicEnabled && !this.isMusicPlaying) {
            this.startBackgroundMusic();
          }
        });
      } else if (this.audioCtx && this.audioCtx.state === "running") {
        this.isUnlocked = true;
        this.updateAudioUnlockPrompt(false);
        if (this.musicEnabled && !this.isMusicPlaying) {
          this.startBackgroundMusic();
        }
      }
    };

    window.addEventListener("pointerdown", unlock, { once: false });
    window.addEventListener("keydown", unlock, { once: false });
    window.addEventListener("touchstart", unlock, { once: false });
  }

  updateAudioUnlockPrompt(show) {
    const prompt = document.getElementById("audio-unlock-pill");
    if (prompt) {
      prompt.style.display = show ? "flex" : "none";
    }
  }

  setMusicEnabled(enabled) {
    this.musicEnabled = enabled;
    this.saveSettings();
    if (this.musicGain && this.audioCtx) {
      this.musicGain.gain.setTargetAtTime(
        enabled ? this.musicVolume : 0,
        this.audioCtx.currentTime,
        0.1
      );
    }
    if (enabled && !this.isMusicPlaying) {
      this.startBackgroundMusic();
    }
  }

  setSfxEnabled(enabled) {
    this.sfxEnabled = enabled;
    this.saveSettings();
    if (this.sfxGain && this.audioCtx) {
      this.sfxGain.gain.setTargetAtTime(
        enabled ? this.sfxVolume : 0,
        this.audioCtx.currentTime,
        0.05
      );
    }
  }

  setMusicVolume(vol) {
    this.musicVolume = Math.max(0, Math.min(1, vol));
    this.saveSettings();
    if (this.musicGain && this.audioCtx && this.musicEnabled) {
      this.musicGain.gain.setTargetAtTime(
        this.musicVolume,
        this.audioCtx.currentTime,
        0.05
      );
    }
  }

  setSfxVolume(vol) {
    this.sfxVolume = Math.max(0, Math.min(1, vol));
    this.saveSettings();
    if (this.sfxGain && this.audioCtx && this.sfxEnabled) {
      this.sfxGain.gain.setTargetAtTime(
        this.sfxVolume,
        this.audioCtx.currentTime,
        0.05
      );
    }
  }

  setAnimationsEnabled(enabled) {
    this.animationsEnabled = enabled;
    this.saveSettings();
    document.body.classList.toggle("animations-disabled", !enabled);
  }

  // Compatibility helpers
  toggleMute() {
    const newState = !this.sfxEnabled;
    this.setSfxEnabled(newState);
    this.setMusicEnabled(newState);
    return !newState;
  }

  isMuted() {
    return !this.sfxEnabled && !this.musicEnabled;
  }

  /* ========================================================================= */
  /* AMBIENT BACKGROUND MUSIC ENGINE (Procedural, Seamless & Non-distracting)  */
  /* ========================================================================= */

  startBackgroundMusic() {
    if (this.isMusicPlaying || !this.musicEnabled) return;
    this.init();
    if (!this.audioCtx || this.audioCtx.state !== "running") return;

    this.isMusicPlaying = true;
    this.playAmbientChordCycle();
  }

  stopBackgroundMusic() {
    this.isMusicPlaying = false;
    if (this.musicTimer) {
      clearTimeout(this.musicTimer);
      this.musicTimer = null;
    }
  }

  playAmbientChordCycle() {
    if (!this.isMusicPlaying || !this.musicEnabled || !this.audioCtx) return;

    // Harmonic progression suited for a calm, luxurious card game (Am9 -> Fmaj7#11 -> Dm9 -> Em7)
    const chords = [
      [110.00, 261.63, 329.63, 392.00, 493.88], // A2, C4, E4, G4, B4 (Am9)
      [87.31, 261.63, 329.63, 369.99, 493.88],  // F2, C4, E4, F#4, B4 (Fmaj7#11)
      [146.83, 220.00, 261.63, 329.63, 392.00], // D3, A3, C4, E4, G4 (Dm9)
      [82.41, 196.00, 246.94, 293.66, 392.00],  // E2, G3, B3, D4, G4 (Em7)
    ];

    const chord = chords[this.currentMusicChordIndex];
    this.currentMusicChordIndex = (this.currentMusicChordIndex + 1) % chords.length;

    const duration = 5.5; // seconds per chord
    const now = this.audioCtx.currentTime;

    try {
      chord.forEach((freq, idx) => {
        const osc = this.audioCtx.createOscillator();
        const gain = this.audioCtx.createGain();
        const filter = this.audioCtx.createBiquadFilter();

        // Warm sine and triangle mix
        osc.type = idx === 0 ? "sine" : "triangle";
        osc.frequency.setValueAtTime(freq, now);

        // Gentle low-pass filter to keep it soft and in the background
        filter.type = "lowpass";
        filter.frequency.setValueAtTime(380 + idx * 40, now);

        // Slow swelling envelope
        const maxVol = (idx === 0 ? 0.08 : 0.035) * (1 / (idx + 1));
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.exponentialRampToValueAtTime(maxVol, now + 1.8);
        gain.gain.setValueAtTime(maxVol, now + duration - 1.8);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

        osc.connect(filter);
        filter.connect(gain);
        gain.connect(this.musicGain);

        osc.start(now);
        osc.stop(now + duration + 0.1);
      });
    } catch (e) {}

    // Schedule next chord slightly overlapping for a smooth crossfade
    this.musicTimer = setTimeout(() => {
      this.playAmbientChordCycle();
    }, (duration - 0.8) * 1000);
  }

  /* ========================================================================= */
  /* SOUND EFFECTS (Procedurally synthesized, instant, zero latency)          */
  /* ========================================================================= */

  /**
   * Game start chime / herald
   */
  playGameStart() {
    if (!this.sfxEnabled) return;
    this.init();
    if (!this.audioCtx || this.audioCtx.state !== "running") return;

    try {
      const now = this.audioCtx.currentTime;
      const notes = [392.00, 523.25, 659.25, 783.99]; // G4, C5, E5, G5
      notes.forEach((freq, i) => {
        const osc = this.audioCtx.createOscillator();
        const gain = this.audioCtx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, now + i * 0.08);

        gain.gain.setValueAtTime(0.2, now + i * 0.08);
        gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.08 + 0.35);

        osc.connect(gain);
        gain.connect(this.sfxGain);

        osc.start(now + i * 0.08);
        osc.stop(now + i * 0.08 + 0.36);
      });
    } catch (e) {}
  }

  /**
   * Card deal swoosh / rustle
   */
  playDeal() {
    if (!this.sfxEnabled) return;
    this.init();
    if (!this.audioCtx || this.audioCtx.state !== "running") return;

    try {
      const now = this.audioCtx.currentTime;
      // White noise burst filtered as card sliding on felt
      const bufferSize = this.audioCtx.sampleRate * 0.06;
      const buffer = this.audioCtx.createBuffer(1, bufferSize, this.audioCtx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = Math.random() * 2 - 1;
      }

      const noise = this.audioCtx.createBufferSource();
      noise.buffer = buffer;

      const filter = this.audioCtx.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.setValueAtTime(1400, now);
      filter.Q.setValueAtTime(3, now);

      const gain = this.audioCtx.createGain();
      gain.gain.setValueAtTime(0.25, now);
      gain.gain.exponentialRampToValueAtTime(0.01, now + 0.06);

      noise.connect(filter);
      filter.connect(gain);
      gain.connect(this.sfxGain);

      noise.start(now);
    } catch (e) {}
  }

  /**
   * Card play snap on table
   */
  playCard() {
    if (!this.sfxEnabled) return;
    this.init();
    if (!this.audioCtx || this.audioCtx.state !== "running") return;

    try {
      const now = this.audioCtx.currentTime;
      const osc = this.audioCtx.createOscillator();
      const gain = this.audioCtx.createGain();

      osc.type = "triangle";
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.exponentialRampToValueAtTime(110, now + 0.07);

      gain.gain.setValueAtTime(0.35, now);
      gain.gain.exponentialRampToValueAtTime(0.005, now + 0.07);

      osc.connect(gain);
      gain.connect(this.sfxGain);

      osc.start(now);
      osc.stop(now + 0.075);
    } catch (e) {}
  }

  /**
   * Ready button click chime
   */
  playReady() {
    if (!this.sfxEnabled) return;
    this.init();
    if (!this.audioCtx || this.audioCtx.state !== "running") return;

    try {
      const now = this.audioCtx.currentTime;
      [440, 659.25].forEach((freq, i) => {
        const osc = this.audioCtx.createOscillator();
        const gain = this.audioCtx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, now + i * 0.07);

        gain.gain.setValueAtTime(0.18, now + i * 0.07);
        gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.07 + 0.2);

        osc.connect(gain);
        gain.connect(this.sfxGain);

        osc.start(now + i * 0.07);
        osc.stop(now + i * 0.07 + 0.22);
      });
    } catch (e) {}
  }

  /**
   * Your turn notification alert (gentle bell ping)
   */
  playYourTurn() {
    if (!this.sfxEnabled) return;
    this.init();
    if (!this.audioCtx || this.audioCtx.state !== "running") return;

    try {
      const now = this.audioCtx.currentTime;
      const osc = this.audioCtx.createOscillator();
      const gain = this.audioCtx.createGain();

      osc.type = "sine";
      osc.frequency.setValueAtTime(880, now); // A5 bell
      osc.frequency.exponentialRampToValueAtTime(880, now + 0.02);

      gain.gain.setValueAtTime(0.28, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.5);

      osc.connect(gain);
      gain.connect(this.sfxGain);

      osc.start(now);
      osc.stop(now + 0.52);
    } catch (e) {}
  }

  /**
   * Bid button select click
   */
  playBidSelect() {
    if (!this.sfxEnabled) return;
    this.init();
    if (!this.audioCtx || this.audioCtx.state !== "running") return;

    try {
      const now = this.audioCtx.currentTime;
      const osc = this.audioCtx.createOscillator();
      const gain = this.audioCtx.createGain();

      osc.type = "sine";
      osc.frequency.setValueAtTime(600, now);
      osc.frequency.exponentialRampToValueAtTime(300, now + 0.04);

      gain.gain.setValueAtTime(0.15, now);
      gain.gain.exponentialRampToValueAtTime(0.005, now + 0.04);

      osc.connect(gain);
      gain.connect(this.sfxGain);

      osc.start(now);
      osc.stop(now + 0.045);
    } catch (e) {}
  }

  /**
   * Bid confirm tone
   */
  playBidConfirm() {
    if (!this.sfxEnabled) return;
    this.init();
    if (!this.audioCtx || this.audioCtx.state !== "running") return;

    try {
      const now = this.audioCtx.currentTime;
      [523.25, 783.99].forEach((freq, i) => {
        const osc = this.audioCtx.createOscillator();
        const gain = this.audioCtx.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(freq, now + i * 0.06);

        gain.gain.setValueAtTime(0.2, now + i * 0.06);
        gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.06 + 0.25);

        osc.connect(gain);
        gain.connect(this.sfxGain);

        osc.start(now + i * 0.06);
        osc.stop(now + i * 0.06 + 0.26);
      });
    } catch (e) {}
  }

  /**
   * Trick win chime
   */
  playTrickWin() {
    if (!this.sfxEnabled) return;
    this.init();
    if (!this.audioCtx || this.audioCtx.state !== "running") return;

    try {
      const now = this.audioCtx.currentTime;
      const notes = [523.25, 659.25, 783.99, 1046.5]; // C5, E5, G5, C6
      notes.forEach((freq, index) => {
        const osc = this.audioCtx.createOscillator();
        const gain = this.audioCtx.createGain();

        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, now + index * 0.07);

        gain.gain.setValueAtTime(0.2, now + index * 0.07);
        gain.gain.exponentialRampToValueAtTime(0.001, now + index * 0.07 + 0.3);

        osc.connect(gain);
        gain.connect(this.sfxGain);

        osc.start(now + index * 0.07);
        osc.stop(now + index * 0.07 + 0.32);
      });
    } catch (e) {}
  }

  /**
   * Round complete fanfare
   */
  playRoundComplete() {
    if (!this.sfxEnabled) return;
    this.init();
    if (!this.audioCtx || this.audioCtx.state !== "running") return;

    try {
      const now = this.audioCtx.currentTime;
      const notes = [440, 554.37, 659.25, 880]; // A4, C#5, E5, A5
      notes.forEach((freq, i) => {
        const osc = this.audioCtx.createOscillator();
        const gain = this.audioCtx.createGain();

        osc.type = "triangle";
        osc.frequency.setValueAtTime(freq, now + i * 0.1);

        gain.gain.setValueAtTime(0.22, now + i * 0.1);
        gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.1 + 0.45);

        osc.connect(gain);
        gain.connect(this.sfxGain);

        osc.start(now + i * 0.1);
        osc.stop(now + i * 0.1 + 0.46);
      });
    } catch (e) {}
  }

  /**
   * Score update tick
   */
  playScoreUpdate() {
    if (!this.sfxEnabled) return;
    this.init();
    if (!this.audioCtx || this.audioCtx.state !== "running") return;

    try {
      const now = this.audioCtx.currentTime;
      const osc = this.audioCtx.createOscillator();
      const gain = this.audioCtx.createGain();

      osc.type = "sine";
      osc.frequency.setValueAtTime(800, now);
      osc.frequency.exponentialRampToValueAtTime(1200, now + 0.05);

      gain.gain.setValueAtTime(0.12, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);

      osc.connect(gain);
      gain.connect(this.sfxGain);

      osc.start(now);
      osc.stop(now + 0.065);
    } catch (e) {}
  }

  /**
   * Victory fanfare (Game Over)
   */
  playFanfare() {
    if (!this.sfxEnabled) return;
    this.init();
    if (!this.audioCtx || this.audioCtx.state !== "running") return;

    try {
      const now = this.audioCtx.currentTime;
      const chords = [
        [523.25, 659.25, 783.99],          // C major
        [587.33, 739.99, 880.00],          // D major
        [659.25, 830.61, 987.77],          // E major
        [1046.50, 1318.51, 1567.98]        // High C major
      ];

      chords.forEach((chord, step) => {
        chord.forEach((freq) => {
          const osc = this.audioCtx.createOscillator();
          const gain = this.audioCtx.createGain();

          osc.type = "triangle";
          osc.frequency.setValueAtTime(freq, now + step * 0.2);

          const duration = step === 3 ? 0.8 : 0.28;
          gain.gain.setValueAtTime(0.25, now + step * 0.2);
          gain.gain.exponentialRampToValueAtTime(0.001, now + step * 0.2 + duration);

          osc.connect(gain);
          gain.connect(this.sfxGain);

          osc.start(now + step * 0.2);
          osc.stop(now + step * 0.2 + duration + 0.02);
        });
      });
    } catch (e) {}
  }

  /**
   * Invalid move / forbidden bid sound
   */
  playError() {
    if (!this.sfxEnabled) return;
    this.init();
    if (!this.audioCtx || this.audioCtx.state !== "running") return;

    try {
      const now = this.audioCtx.currentTime;
      const osc = this.audioCtx.createOscillator();
      const gain = this.audioCtx.createGain();

      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(140, now);
      osc.frequency.setValueAtTime(110, now + 0.08);

      gain.gain.setValueAtTime(0.18, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);

      osc.connect(gain);
      gain.connect(this.sfxGain);

      osc.start(now);
      osc.stop(now + 0.22);
    } catch (e) {}
  }

  /* ========================================================================= */
  /* DUPLICATE SOUND FILTERING BASED ON STATE TRANSITIONS                     */
  /* ========================================================================= */

  handleStateTransitions(state) {
    if (!state || !state.round) return;

    const round = state.round;
    const yourId = state.yourPlayer ? state.yourPlayer.id : null;

    // 1. Detect Round Phase Changes
    if (this.lastState.roundPhase !== round.roundPhase) {
      const prev = this.lastState.roundPhase;
      this.lastState.roundPhase = round.roundPhase;

      if (round.roundPhase === "BIDDING" && prev !== "BIDDING") {
        // Bidding phase started
        this.playDeal();
      } else if (round.roundPhase === "ROUND_RESULT") {
        this.playRoundComplete();
      }
    }

    // 2. Detect Game Phase Changes
    if (this.lastState.gamePhase !== state.gamePhase) {
      this.lastState.gamePhase = state.gamePhase;
      if (state.gamePhase === "GAME_OVER") {
        this.playFanfare();
      }
    }

    // 3. Detect "Your Turn to Bid" transition
    if (round.roundPhase === "BIDDING") {
      if (
        round.currentBidderId === yourId &&
        this.lastState.currentBidderId !== yourId
      ) {
        this.playYourTurn();
      }
      this.lastState.currentBidderId = round.currentBidderId;
    } else {
      this.lastState.currentBidderId = null;
    }

    // 4. Detect "Your Turn to Play" transition
    if (round.roundPhase === "PLAYING") {
      if (
        round.currentPlayerId === yourId &&
        this.lastState.currentPlayerId !== yourId
      ) {
        this.playYourTurn();
      }
      this.lastState.currentPlayerId = round.currentPlayerId;
    } else {
      this.lastState.currentPlayerId = null;
    }

    // 5. Detect Score Changes to trigger score-update sound
    if (state.players && state.players.length > 0) {
      const currentScoreHash = state.players
        .map((p) => `${p.id}:${p.totalScore}`)
        .join("|");
      if (
        this.lastState.scoreHash &&
        this.lastState.scoreHash !== currentScoreHash
      ) {
        this.playScoreUpdate();
      }
      this.lastState.scoreHash = currentScoreHash;
    }
  }
}

window.soundManager = new SoundManager();
