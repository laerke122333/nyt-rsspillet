import { useState, useEffect, useCallback } from "react";
import {
  Sparkles,
  Trophy,
  Users,
  LockKeyhole,
  ArrowRight,
  PartyPopper,
  Zap,
  Copy,
  Check,
  Crown,
  LogOut,
  Play,
} from "lucide-react";
import { supabase } from "./lib/supabase";
import "./App.css";

function App() {
  const [name, setName] = useState("");
  const [roomCode, setRoomCode] = useState("");
  const [mode, setMode] = useState("home");
  const [room, setRoom] = useState(null);
  const [players, setPlayers] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [myMission, setMyMission] = useState(null);
  const [activeWindows, setActiveWindows] = useState([]);
  const [completedMissionText, setCompletedMissionText] = useState("");
  const [now, setNow] = useState(Date.now());
  const [completingMission, setCompletingMission] = useState(false);
  const [showFireworks, setShowFireworks] = useState(false);
  const [missionsFinished, setMissionsFinished] = useState(false);
  const [accusationTargets, setAccusationTargets] = useState([]);
  const [pendingAccusations, setPendingAccusations] = useState([]);
  const [selectedTarget, setSelectedTarget] = useState("");
  const [guessText, setGuessText] = useState("");
  const [submittingAccusation, setSubmittingAccusation] = useState(false);
  const [respondingTo, setRespondingTo] = useState("");
  const [durationHours, setDurationHours] = useState("3");
  const [durationMinutes, setDurationMinutes] = useState("0");
  const [gameEndsAt, setGameEndsAt] = useState(null);
  const [showAccusationToast, setShowAccusationToast] = useState(false);
  const [finalPlayers, setFinalPlayers] = useState([]);

  const getUser = async () => {
    const {
      data: { session },
      error: sessionError,
    } = await supabase.auth.getSession();

    if (sessionError) throw sessionError;

    if (session?.user) return session.user;

    const { data, error: loginError } = await supabase.auth.signInAnonymously();

    if (loginError) throw loginError;

    return data.user;
  };

  const loadPlayers = useCallback(async (roomId) => {
    // Hent spillernavne og point via en sikker funktion.
    // Point returneres først, når spillerens anklagevindue er lukket.
    const { data, error } = await supabase.rpc("get_public_leaderboard", {
      p_room_id: roomId,
    });

    if (error) {
      setError(error.message);
      return;
    }

    setPlayers(
      (data || []).map((player) => ({
        id: player.player_id,
        player_name: player.player_name,
        score: player.score,
        score_visible: player.score_visible,
        user_id: player.user_id,
      })),
    );
  }, []);

  const loadFinalLeaderboard = useCallback(async (roomId) => {
    const { data, error } = await supabase.rpc("get_final_leaderboard", {
      p_room_id: roomId,
    });

    if (error) {
      console.error("Kunne ikke hente slutresultatet:", error);
      setError(error.message || "Kunne ikke hente scoreboardet.");
      return;
    }

    setFinalPlayers(
      (data || []).map((player) => ({
        id: player.player_id,
        player_name: player.player_name,
        score: Number(player.score ?? 0),
      })),
    );
  }, []);

  const createRoom = async () => {
    if (!name.trim()) {
      setError("Indtast dit navn først.");
      return;
    }

    setLoading(true);
    setError("");

    try {
      const user = await getUser();
      localStorage.removeItem(`nytaars-kaos-left-${user.id}`);

      const { data, error } = await supabase.rpc("create_game_room", {
        p_player_name: name.trim(),
      });

      if (error) throw error;

      const result = data[0];

      setRoom({
        id: result.room_id,
        code: result.room_code,
        playerId: result.player_id,
      });

      await loadPlayers(result.room_id);
      setMode("lobby");
    } catch (err) {
      setError(err.message || "Kunne ikke oprette spillet.");
    } finally {
      setLoading(false);
    }
  };

  const joinRoom = async () => {
    if (!name.trim() || !roomCode.trim()) {
      setError("Indtast både navn og rumkode.");
      return;
    }

    setLoading(true);
    setError("");

    try {
      const user = await getUser();
      localStorage.removeItem(`nytaars-kaos-left-${user.id}`);

      const { data, error } = await supabase.rpc("join_game_room", {
        p_room_code: roomCode.trim().toUpperCase(),
        p_player_name: name.trim(),
      });

      if (error) throw error;

      const result = data[0];

      setRoom({
        id: result.room_id,
        code: result.room_code,
        playerId: result.player_id,
      });

      await loadPlayers(result.room_id);

      const { data: joinedRoom, error: roomStatusError } = await supabase
        .from("game_rooms")
        .select("status")
        .eq("id", result.room_id)
        .single();

      if (roomStatusError) throw roomStatusError;

      setMode(joinedRoom.status === "active" ? "started" : "lobby");
    } catch (err) {
      setError(err.message || "Kunne ikke deltage i spillet.");
    } finally {
      setLoading(false);
    }
  };

  // Gendan spillerens aktive spil efter en sideopdatering.
  // Supabase gemmer normalt login-sessionen; her gendanner vi selve rummet.
  useEffect(() => {
    let isMounted = true;

    const restoreRoom = async () => {
      try {
        const {
          data: { session },
          error: sessionError,
        } = await supabase.auth.getSession();

        if (sessionError) throw sessionError;
        if (!session?.user || !isMounted) return;

        // Hvis spilleren selv har forladt spillet, skal det ikke gendannes
        // automatisk ved næste sideopdatering.
        const hasLeftRoom = localStorage.getItem(
          `nytaars-kaos-left-${session.user.id}`,
        );
        if (hasLeftRoom === "true") return;

        const { data: membership, error: membershipError } = await supabase
          .from("game_players")
          .select("id, room_id, player_name, joined_at")
          .eq("user_id", session.user.id)
          .order("joined_at", { ascending: false })
          .limit(1)
          .maybeSingle();

        if (membershipError) throw membershipError;
        if (!membership || !isMounted) return;

        const { data: savedRoom, error: roomError } = await supabase
          .from("game_rooms")
          .select("id, room_code, status, ends_at")
          .eq("id", membership.room_id)
          .maybeSingle();

        if (roomError) throw roomError;
        if (!savedRoom || !isMounted) return;
        if (!["lobby", "active"].includes(savedRoom.status)) return;

        setName(membership.player_name || "");
        setRoom({
          id: savedRoom.id,
          code: savedRoom.room_code,
          playerId: membership.id,
        });
        setGameEndsAt(savedRoom.ends_at || null);
        setMode(savedRoom.status === "active" ? "started" : "lobby");
      } catch (restoreError) {
        console.error(
          "Kunne ikke gendanne spillet efter refresh:",
          restoreError,
        );
      }
    };

    restoreRoom();

    return () => {
      isMounted = false;
    };
  }, []);

  // Synkroniser spillerlisten og spillets status på alle telefoner
  useEffect(() => {
    if (!room?.id) return;

    let isMounted = true;

    // Hent den aktuelle spillerliste
    loadPlayers(room.id);

    // Kontrollér om spillet allerede er startet
    const checkRoomStatus = async () => {
      const { data, error } = await supabase
        .from("game_rooms")
        .select("status")
        .eq("id", room.id)
        .single();

      if (error) {
        if (isMounted) setError(error.message);
        return;
      }

      if (isMounted && data?.status === "active") {
        setMode("started");
      }
    };

    checkRoomStatus();

    // Lyt efter nye spillere og ændringer i spillets status
    const channel = supabase
      .channel(`room-${room.id}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "game_players",
          filter: `room_id=eq.${room.id}`,
        },
        () => loadPlayers(room.id),
      )
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "game_rooms",
          filter: `id=eq.${room.id}`,
        },
        (payload) => {
          if (payload.new?.status === "active") {
            setMode("started");
          } else if (payload.new?.status === "finished") {
            setMode("finished");
          }
        },
      )
      .subscribe();

    return () => {
      isMounted = false;
      supabase.removeChannel(channel);
    };
  }, [room?.id, loadPlayers]);

  const loadGameEndTime = useCallback(async (roomId) => {
    const { data, error } = await supabase
      .from("game_rooms")
      .select("ends_at")
      .eq("id", roomId)
      .single();

    if (error) {
      console.error("Kunne ikke hente spillets sluttid:", error);
      return;
    }

    setGameEndsAt(data?.ends_at || null);
  }, []);

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(room.code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("Kunne ikke kopiere rumkoden.");
    }
  };

  // Hent kun den aktuelle brugers egen hemmelige mission.
  // RLS-politikken i Supabase sørger for, at andre spilleres missioner ikke kan læses.
  const loadMyMission = useCallback(async (roomId) => {
    // Vis altid den nyeste mission, der endnu ikke er gennemført.
    const { data, error } = await supabase
      .from("player_missions")
      .select("id, mission_text, status, completed_at, assigned_at")
      .eq("room_id", roomId)
      .eq("status", "assigned")
      .order("assigned_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) {
      console.error("Fejl ved hentning af egen mission:", error);
      setError(error.message);
      return;
    }

    if (data) {
      setMyMission(data);
      setMissionsFinished(false);
      return;
    }

    // Ingen aktiv mission: undersøg om spilleren har nået grænsen på fem.
    const { count, error: countError } = await supabase
      .from("player_missions")
      .select("id", { count: "exact", head: true })
      .eq("room_id", roomId);

    if (countError) {
      console.error("Fejl ved optælling af missioner:", countError);
      setError(countError.message);
      return;
    }

    setMyMission(null);
    setMissionsFinished((count || 0) >= 5);
  }, []);

  // Hent kun den aktuelle brugers egne nedtællinger.
  // RPC'en returnerer aldrig andre spilleres sluttidspunkter.
  const loadActiveWindows = useCallback(async (roomId) => {
    const { data, error } = await supabase.rpc("get_my_accusation_windows", {
      p_room_id: roomId,
    });

    if (error) {
      console.error("Fejl ved hentning af egen nedtælling:", error);
      setError(error.message);
      return;
    }

    const windows = (data || []).map((window) => ({
      id: window.window_id,
      ends_at: window.ends_at,
    }));

    setActiveWindows(windows);

    // Hent teksten fra spillerens senest gennemførte mission, så den
    // stadig kan vises efter genindlæsning, mens anklagevinduet er aktivt.
    if (windows.length > 0) {
      const { data: completedMission, error: missionError } = await supabase
        .from("player_missions")
        .select("mission_text")
        .eq("room_id", roomId)
        .eq("status", "completed")
        .order("completed_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (missionError) {
        console.error(
          "Kunne ikke hente teksten fra den gennemførte mission:",
          missionError,
        );
      } else {
        setCompletedMissionText(completedMission?.mission_text || "");
      }
    } else {
      setCompletedMissionText("");
    }
  }, []);

  // Hent kun navne på spillere, der kan anklages – ingen nedtællinger.
  const loadAccusationTargets = useCallback(async (roomId) => {
    const { data, error } = await supabase.rpc("get_accusation_targets", {
      p_room_id: roomId,
    });

    if (error) {
      console.error("Fejl ved hentning af spillere, der kan anklages:", error);
      return;
    }

    setAccusationTargets(data || []);
  }, []);

  const loadPendingAccusations = useCallback(async (roomId) => {
    const { data, error } = await supabase.rpc("get_my_pending_accusations", {
      p_room_id: roomId,
    });

    if (error) {
      console.error("Fejl ved hentning af ventende anklager:", error);
      return;
    }

    setPendingAccusations(data || []);
  }, []);

  const submitAccusation = async () => {
    if (!selectedTarget || !guessText.trim() || submittingAccusation) return;

    setSubmittingAccusation(true);
    setError("");

    try {
      const { error } = await supabase.rpc("submit_mission_accusation", {
        p_room_id: room.id,
        p_target_player_id: selectedTarget,
        p_guess_text: guessText.trim(),
      });

      if (error) throw error;

      setSelectedTarget("");
      setGuessText("");
      await loadAccusationTargets(room.id);
      setError("");
      setShowAccusationToast(true);
      window.setTimeout(() => setShowAccusationToast(false), 3200);
    } catch (err) {
      setError(err.message || "Anklagen kunne ikke sendes.");
    } finally {
      setSubmittingAccusation(false);
    }
  };

  const respondToAccusation = async (accusationId, isCorrect) => {
    if (respondingTo) return;

    setRespondingTo(accusationId);
    setError("");

    try {
      const { error } = await supabase.rpc("respond_to_mission_accusation", {
        p_accusation_id: accusationId,
        p_is_correct: isCorrect,
      });

      if (error) throw error;

      await Promise.all([
        loadPendingAccusations(room.id),
        loadPlayers(room.id),
      ]);
    } catch (err) {
      setError(err.message || "Anklagen kunne ikke afgøres.");
    } finally {
      setRespondingTo("");
    }
  };

  // Hent spillets private og offentlige anklagedata, når spillet er startet.
  useEffect(() => {
    if (!room?.id || mode !== "started") return;

    const refreshGameData = () => {
      loadMyMission(room.id);
      loadActiveWindows(room.id);
      loadAccusationTargets(room.id);
      loadPendingAccusations(room.id);
      loadPlayers(room.id);
      loadGameEndTime(room.id);
    };

    refreshGameData();

    // Polling sikrer, at andre spilleres aktive anklagevinduer opdages,
    // uden at deres nedtællinger sendes til klienten.
    const refreshInterval = window.setInterval(refreshGameData, 4000);

    const channel = supabase
      .channel(`game-updates-${room.id}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "player_missions",
          filter: `room_id=eq.${room.id}`,
        },
        () => {
          loadMyMission(room.id);
          loadActiveWindows(room.id);
          loadAccusationTargets(room.id);
        },
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "mission_accusations",
          filter: `room_id=eq.${room.id}`,
        },
        () => {
          loadPendingAccusations(room.id);
          loadPlayers(room.id);
          // Opdater straks anklagemål og nedtællinger, når en anklage oprettes.
          loadActiveWindows(room.id);
          loadAccusationTargets(room.id);
        },
      )
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "game_players",
          filter: `room_id=eq.${room.id}`,
        },
        () => loadPlayers(room.id),
      )
      .subscribe();

    return () => {
      window.clearInterval(refreshInterval);
      supabase.removeChannel(channel);
    };
  }, [
    room?.id,
    mode,
    loadMyMission,
    loadActiveWindows,
    loadAccusationTargets,
    loadPendingAccusations,
    loadPlayers,
    loadGameEndTime,
  ]);

  // Opdater den viste nedtælling hvert sekund.
  // Den egentlige sluttid gemmes i databasen og nulstilles derfor ikke ved refresh.
  useEffect(() => {
    if (activeWindows.length === 0 && !gameEndsAt) return;

    const intervalId = window.setInterval(() => {
      setNow(Date.now());
    }, 1000);

    return () => window.clearInterval(intervalId);
  }, [activeWindows.length, gameEndsAt]);

  // Når den fælles sluttid nås, afsluttes spillet i databasen.
  useEffect(() => {
    if (!room?.id || !gameEndsAt || mode !== "started") return;
    if (new Date(gameEndsAt).getTime() > now) return;

    let cancelled = false;
    const finishGame = async () => {
      const { error } = await supabase.rpc("finish_game_if_expired", {
        p_room_id: room.id,
      });
      if (error) {
        console.error("Kunne ikke afslutte spillet automatisk:", error);
        return;
      }
      if (!cancelled) {
        await loadFinalLeaderboard(room.id);
        setMode("finished");
      }
    };

    finishGame();
    return () => {
      cancelled = true;
    };
  }, [room?.id, gameEndsAt, now, mode, loadFinalLeaderboard]);

  // Registrér gennemførelse sikkert via databasefunktionen.
  const completeMission = async () => {
    if (!myMission || myMission.status !== "assigned" || completingMission) {
      return;
    }

    setCompletingMission(true);
    setError("");

    try {
      const { error } = await supabase.rpc("complete_my_mission", {
        p_mission_id: myMission.id,
      });

      if (error) throw error;

      // Vis en kort fyrværkeri-animation, når missionen er gemt korrekt.
      setShowFireworks(true);
      window.setTimeout(() => setShowFireworks(false), 2800);

      await Promise.all([loadMyMission(room.id), loadActiveWindows(room.id)]);
    } catch (err) {
      console.error("Fejl ved gennemførelse af mission:", err);
      setError(err.message || "Kunne ikke registrere missionen.");
    } finally {
      setCompletingMission(false);
    }
  };

  // Værten starter spillet
  const startGame = async () => {
    if (!isHost) {
      setError("Kun værten kan starte spillet.");
      return;
    }

    setLoading(true);
    setError("");

    try {
      const totalMinutes =
        Number(durationHours || 0) * 60 + Number(durationMinutes || 0);

      if (
        !Number.isInteger(totalMinutes) ||
        totalMinutes < 1 ||
        totalMinutes > 720
      ) {
        throw new Error("Vælg en spilletid mellem 1 minut og 12 timer.");
      }

      const { error } = await supabase.rpc("start_game_room_with_duration", {
        p_room_id: room.id,
        p_duration_minutes: totalMinutes,
      });

      if (error) throw error;

      await loadGameEndTime(room.id);
      setMode("started");
    } catch (err) {
      setError(err.message || "Kunne ikke starte spillet.");
    } finally {
      setLoading(false);
    }
  };

  const leaveRoom = async () => {
    // Gem lokalt, at spilleren bevidst har forladt rummet.
    // Dermed gendanner refresh-funktionen ikke det gamle spil.
    const {
      data: { session },
    } = await supabase.auth.getSession();

    if (session?.user) {
      localStorage.setItem(`nytaars-kaos-left-${session.user.id}`, "true");
    }

    setRoom(null);
    setPlayers([]);
    setMyMission(null);
    setActiveWindows([]);
    setAccusationTargets([]);
    setPendingAccusations([]);
    setMode("home");
    setError("");
  };

  const isHost = room && players.length > 0 && players[0].id === room.playerId;

  return (
    <main className="app">
      <nav className="navbar">
        <a href="/" className="brand">
          <span className="brand-icon">
            <Sparkles size={21} />
          </span>
          NYTÅRS <span>SPILLET</span>
        </a>

        <div className="nav-status">
         
          NYTÅRSAFTEN 2026
        </div>
      </nav>

      {/* FORSIDE */}
      {mode === "home" && (
        <>
          <section className="hero">
            <div className="hero-glow" />

            <div className="hero-content">
              <div className="eyebrow">
                <PartyPopper size={16} />
                <span>NYTÅR HOS MATHIAS & LÆRKE</span>
              </div>

              <h1>
                VELKOMMEN TIL
                <br />
                <span>NYTÅRSSPILLET</span>
              </h1>

              <p className="hero-description">
                (Forhåbenlig) en sjovere version af bordmissioner🤞🏼🥳
                
              </p>

              <div className="entry-form">
                <label htmlFor="playerName">DIT SPILLERNAVN</label>

                <input
                  id="playerName"
                  className="code-input"
                  placeholder="Indtast dit navn..."
                  maxLength={30}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />

                <button
                  className="primary-button"
                  onClick={createRoom}
                  disabled={loading}
                >
                  <Sparkles size={19} />
                  {loading ? "OPRETTER..." : "OPRET SPIL"}
                  <ArrowRight size={18} />
                </button>

                <div className="join-divider">
                  <span>ELLER DELTAG I ET SPIL</span>
                </div>

                <input
                  className="code-input"
                  placeholder="INDTAST RUMKODE"
                  maxLength={6}
                  value={roomCode}
                  onChange={(e) => setRoomCode(e.target.value.toUpperCase())}
                />

                <button
                  className="secondary-button"
                  onClick={joinRoom}
                  disabled={loading}
                >
                  <Users size={19} />
                  {loading ? "TILSLUTTER..." : "DELTAG I SPIL"}
                </button>
              </div>

              {error && <div className="error-message">{error}</div>}
            </div>

            <div className="hero-decoration decoration-one">✦</div>
            <div className="hero-decoration decoration-two">✧</div>
            <div className="hero-decoration decoration-three">✦</div>
          </section>

          <section className="features">
            <div className="section-heading">
              <span>HVAD VENTER DIG?</span>
              <h2>Spillets regler er simple.</h2>
              <p>Men det er missionerne bestemt ikke.</p>
            </div>

            <div className="feature-grid">
              <article className="feature-card">
                <div className="feature-icon blue">
                  <LockKeyhole size={23} />
                </div>
                <span className="feature-number"></span>
                <h3>Få din hemmelige mission</h3>
                <p>
                  Når værten starter spillet, får alle en personlig mission.
                  Hold den hemmelig, og prøv at gennemføre den uden at blive
                  opdaget. Du kan få op til 5 missioner.
                </p>
              </article>

              <article className="feature-card">
                <div className="feature-icon gold">
                  <Trophy size={23} />
                </div>
                <span className="feature-number"></span>
                <h3>Gennemfør og få point</h3>
                <p>
                  Gennemfører du din mission, får du 100 point. Derefter starter
                  et hemmeligt anklagevindue på 5 minutter.
                </p>
              </article>

              <article className="feature-card">
                <div className="feature-icon blue">
                  <Users size={23} />
                </div>
                <span className="feature-number"></span>
                <h3>Anklag dine venner</h3>
                <p>
                  Gæt en spillers mission i anklagevinduet. Korrekt gæt giver
                  dig 25 point, mens et forkert gæt koster 25 point.
                </p>
              </article>
            </div>
          </section>
        </>
      )}

      {/* LOBBY */}
      {mode === "lobby" && room && (
        <section className="lobby-page">
          <div className="lobby-card">
            <div className="eyebrow">
              <PartyPopper size={16} />
              SPILRUM OPRETTET
            </div>

            <h1>
              KLAR TIL
              <br />
              <span>KAOS?</span>
            </h1>

            <p className="hero-description">
              Del rumkoden med dine venner, så de kan deltage.
            </p>

            <div className="room-code-box">
              <span>DIN RUMKODE</span>

              <div className="room-code">{room.code}</div>

              <button className="copy-button" onClick={copyCode}>
                {copied ? <Check size={17} /> : <Copy size={17} />}
                {copied ? "KOPIERET" : "KOPIÉR KODE"}
              </button>
            </div>

            {/* SPILLERANTAL UDEN BEGRÆNSNING */}
            <div className="players-heading">
              <h2>
                <Users size={21} />
                SPILLERE I LOBBYEN
              </h2>

              <span>
                {players.length} {players.length === 1 ? "SPILLER" : "SPILLERE"}
              </span>
            </div>

            {/* VIS KUN DE FAKTISKE SPILLERE */}
            <div className="player-list">
              {players.map((player, index) => (
                <div className="player-item" key={player.id}>
                  <div className="player-avatar">
                    {player.player_name.charAt(0).toUpperCase()}
                  </div>

                  <span>{player.player_name}</span>

                  {index === 0 && (
                    <span className="host-label">
                      <Crown size={13} /> VÆRT
                    </span>
                  )}
                </div>
              ))}
            </div>

            {/* VÆRTENS STARTKNAP */}
            {isHost ? (
              <div className="host-start-area">
                <div className="game-duration-picker">
                  <label>HVOR LÆNGE SKAL SPILLET VARE?</label>
                  <div className="duration-inputs">
                    <div>
                      <input
                        type="number"
                        min="0"
                        max="12"
                        value={durationHours}
                        onChange={(event) =>
                          setDurationHours(event.target.value)
                        }
                        aria-label="Timer"
                      />
                      <span>timer</span>
                    </div>
                    <div>
                      <input
                        type="number"
                        min="0"
                        max="59"
                        value={durationMinutes}
                        onChange={(event) =>
                          setDurationMinutes(event.target.value)
                        }
                        aria-label="Minutter"
                      />
                      <span>minutter</span>
                    </div>
                  </div>
                  <p>
                    Alle spillere får den samme nedtælling, når spillet starter.
                  </p>
                </div>

                <p className="lobby-waiting">
                  <span className="status-dot" />
                  ALLE SPILLERE KAN DELTAGE FRIT
                </p>

                <button
                  className="primary-button start-game-button"
                  onClick={startGame}
                  disabled={loading || players.length === 0}
                >
                  <Play size={21} />
                  {loading ? "STARTER SPILLET..." : "START SPILLET"}
                </button>

                <p className="start-hint">
                  Start, når alle dine venner er kommet ind.
                </p>
              </div>
            ) : (
              <div className="lobby-waiting">
                <span className="status-dot" />
                VENTER PÅ AT VÆRTEN STARTER SPILLET
              </div>
            )}

            <button
              className="secondary-button leave-button"
              onClick={leaveRoom}
            >
              <LogOut size={17} />
              TILBAGE TIL FORSIDEN
            </button>

            {error && <div className="error-message">{error}</div>}
          </div>
        </section>
      )}

      {/* SPILLET ER STARTET */}
      {mode === "started" && (
        <section className="lobby-page">
          <div className="lobby-card game-card">
            <div className="shared-game-timer">
              <span>SPILLET SLUTTER OM</span>
              <strong>
                {gameEndsAt
                  ? (() => {
                      const secondsLeft = Math.max(
                        0,
                        Math.ceil(
                          (new Date(gameEndsAt).getTime() - now) / 1000,
                        ),
                      );
                      const hours = String(
                        Math.floor(secondsLeft / 3600),
                      ).padStart(2, "0");
                      const minutes = String(
                        Math.floor((secondsLeft % 3600) / 60),
                      ).padStart(2, "0");
                      const seconds = String(secondsLeft % 60).padStart(2, "0");
                      return `${hours}:${minutes}:${seconds}`;
                    })()
                  : "--:--:--"}
              </strong>
            </div>
            {gameEndsAt && new Date(gameEndsAt).getTime() <= now && (
              <div className="game-ended-banner">
                <Trophy size={20} />
                SPILLET ER SLUT!
              </div>
            )}
            <div className="eyebrow">
             GOOD LUCK VENNER!
            </div>

            <h1 className="game-title">
              DIN MISSION
              <br />
              <span>BEGYNDER NU</span>
            </h1>

            {myMission ? (
              <div className="mission-panel">
                <div className="mission-panel-label">
                  DIN PERSONLIGE HOVEDMISSION
                </div>
                <p className="mission-text">{myMission.mission_text}</p>

                {myMission.status === "completed" ? (
                  <div className="mission-completed">
                    <Check size={20} />
                    MISSION REGISTRERET SOM GENNEMFØRT
                  </div>
                ) : (
                  <button
                    className="complete-mission-button"
                    onClick={completeMission}
                    disabled={completingMission}
                  >
                    <Check size={21} />
                    {completingMission
                      ? "REGISTRERER..."
                      : "JEG HAR GENNEMFØRT MISSIONEN"}
                  </button>
                )}
              </div>
            ) : (
              <div className="mission-panel">
                {missionsFinished ? (
                  <>
                    <div className="mission-completed">
                      <Trophy size={20} />
                      DU HAR GENNEMFØRT ALLE 5 HOVEDMISSIONER!
                    </div>
                    <p className="mission-text">
                      Flot arbejde! Du har ikke flere hovedmissioner.
                    </p>
                  </>
                ) : (
                  <p className="mission-text">
                    Din næste mission bliver gjort klar...
                  </p>
                )}
              </div>
            )}

            {activeWindows.map((window) => {
              const secondsLeft = Math.max(
                0,
                Math.ceil((new Date(window.ends_at).getTime() - now) / 1000),
              );
              const minutes = String(Math.floor(secondsLeft / 60)).padStart(
                2,
                "0",
              );
              const seconds = String(secondsLeft % 60).padStart(2, "0");

              return (
                <div className="accusation-panel" key={window.id}>
                  <div className="accusation-heading mission-accusation-heading">
                    <span className="status-dot" />
                    <span className="mission-accusation-text">
                      {completedMissionText || "DIN GENNEMFØRTE MISSION"}
                    </span>
                  </div>
                  <p>Andre spillere kan forsøge at gætte denne mission.</p>
                  <div className="countdown-row">
                    <span>DIN NEDTÆLLING</span>
                    <strong>
                      {minutes}:{seconds}
                    </strong>
                  </div>
                </div>
              );
            })}

            {accusationTargets.length > 0 && (
              <div className="accusation-panel">
                <div className="accusation-heading">
                  <Trophy size={18} />
                  ANKLAG EN SPILLER
                </div>
                <p>
                  Vælg en spiller, og skriv hvad du tror, deres hemmelige
                  mission er. Du kan kun sende én anklage pr. aktivt
                  anklagevindue.
                </p>
                <label className="accusation-label" htmlFor="accusationTarget">
                  HVEM VIL DU ANKLAGE?
                </label>
                <select
                  id="accusationTarget"
                  className="code-input"
                  value={selectedTarget}
                  onChange={(event) => setSelectedTarget(event.target.value)}
                >
                  <option value="">Vælg spiller...</option>
                  {accusationTargets.map((target) => (
                    <option key={target.player_id} value={target.player_id}>
                      {target.player_name}
                    </option>
                  ))}
                </select>
                <label className="accusation-label" htmlFor="guessText">
                  HVAD TROR DU, DERES MISSION ER?
                </label>
                <textarea
                  id="guessText"
                  className="code-input accusation-textarea"
                  placeholder="Skriv dit gæt..."
                  value={guessText}
                  onChange={(event) => setGuessText(event.target.value)}
                  maxLength={300}
                />
                <button
                  className="primary-button accusation-submit"
                  onClick={submitAccusation}
                  disabled={
                    !selectedTarget || !guessText.trim() || submittingAccusation
                  }
                >
                  {submittingAccusation ? "SENDER..." : "SEND ANKLAGE"}
                </button>
              </div>
            )}

            {pendingAccusations.length > 0 && (
              <div className="accusation-panel pending-accusations">
                <div className="accusation-heading">
                  <LockKeyhole size={18} />
                  DU ER BLEVET ANKLAGET
                </div>
                <p>
                  Læs anklagen, og afgør selv, om spilleren har gættet rigtigt.
                </p>
                {pendingAccusations.map((accusation) => (
                  <div
                    className="pending-accusation"
                    key={accusation.accusation_id}
                  >
                    <strong>
                      {accusation.accuser_name} tror, at din mission er:
                    </strong>
                    <p className="mission-text">{accusation.guess_text}</p>
                    <div className="accusation-actions">
                      <button
                        className="accusation-correct-button"
                        onClick={() =>
                          respondToAccusation(accusation.accusation_id, true)
                        }
                        disabled={respondingTo === accusation.accusation_id}
                      >
                        KORREKT (Du får +25 / Han mister -25)
                      </button>
                      <button
                        className="accusation-wrong-button"
                        onClick={() =>
                          respondToAccusation(accusation.accusation_id, false)
                        }
                        disabled={respondingTo === accusation.accusation_id}
                      >
                        FORKERT (-25)
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="leaderboard-panel">
              <div className="accusation-heading">
                <Trophy size={18} />
                RANGLISTE
              </div>
              {[...players]
                .sort((a, b) => (b.score || 0) - (a.score || 0))
                .map((player, index) => (
                  <div className="leaderboard-row" key={player.id}>
                    <span className="leaderboard-position">{index + 1}.</span>
                    <span className="leaderboard-name">
                      {player.player_name}
                      {player.id === room?.playerId ? " (dig)" : ""}
                    </span>
                    <strong>
                      {player.score_visible
                        ? `${player.score ?? 0} point`
                        : "••• point"}
                    </strong>
                  </div>
                ))}
            </div>

            <div className="active-room-code">
              <span className="active-room-code-label">SPILKODE</span>
              <strong className="active-room-code-value">{room?.code}</strong>
              <button
                type="button"
                className="active-room-copy-button"
                onClick={copyCode}
                aria-label="Kopiér spilkode"
                title="Kopiér spilkode"
              >
                {copied ? <Check size={15} /> : <Copy size={15} />}
                {copied ? "KOPIERET" : "KOPIÉR"}
              </button>
            </div>

            <button
              className="secondary-button leave-button game-leave-button"
              onClick={leaveRoom}
            >
              <LogOut size={17} />
              FORLAD SPILLET
            </button>

            {showFireworks && (
              <div className="fireworks-overlay" aria-live="polite">
                <div className="fireworks-message">
                  <span className="fireworks-emoji">🎉</span>
                  <strong>MISSION GENNEMFØRT!</strong>
                  <span>+100 POINT</span>
                </div>
                <div className="fireworks-burst fireworks-burst-one">
                  {Array.from({ length: 24 }, (_, i) => (
                    <span
                      className="firework-particle"
                      key={`burst-one-${i}`}
                      style={{
                        "--angle": `${i * 15}deg`,
                        "--distance": `${95 + (i % 4) * 18}px`,
                        "--delay": `${(i % 5) * 25}ms`,
                      }}
                    />
                  ))}
                </div>
                <div className="fireworks-burst fireworks-burst-two">
                  {Array.from({ length: 20 }, (_, i) => (
                    <span
                      className="firework-particle"
                      key={`burst-two-${i}`}
                      style={{
                        "--angle": `${i * 18}deg`,
                        "--distance": `${65 + (i % 4) * 15}px`,
                        "--delay": `${80 + (i % 5) * 30}ms`,
                      }}
                    />
                  ))}
                </div>
              </div>
            )}

            {showAccusationToast && (
              <div className="accusation-toast" role="status">
                <span className="toast-check">
                  <Check size={22} />
                </span>
                <div>
                  <strong>ANKLAGE SENDT!</strong>
                  <p>Dit gæt er afleveret. Spændingen stiger...</p>
                </div>
              </div>
            )}

            {error && <div className="error-message">{error}</div>}
          </div>
        </section>
      )}

      {mode === "finished" && (
        <section className="lobby-page">
          <div className="lobby-card game-card game-finished-card">
            <div className="feature-icon gold">
              <Trophy size={30} />
            </div>
            <h1 className="game-title">
              SPILLET ER
              <br />
              <span>SLUT!</span>
            </h1>
            <p className="hero-description">
              Tiden er gået! Her er aftenens endelige resultat.
            </p>

            {finalPlayers.length > 0 ? (
              <>
                <div className="winner-celebration">
                  <div className="celebration-spark celebration-spark-one">
                    ✦
                  </div>
                  <div className="celebration-spark celebration-spark-two">
                    ✧
                  </div>
                  <div className="celebration-spark celebration-spark-three">
                    ✦
                  </div>
                  <div className="winner-crown">
                    <Trophy size={38} />
                  </div>
                  <div className="winner-kicker">ÅRETS MESTER</div>
                  <h2>
                    {
                      [...finalPlayers].sort((a, b) => b.score - a.score)[0]
                        .player_name
                    }
                  </h2>
                  <p>
                    {
                      [...finalPlayers].sort((a, b) => b.score - a.score)[0]
                        .score
                    }{" "}
                    POINT
                  </p>
                  <div className="winner-confetti" aria-hidden="true">
                    {Array.from({ length: 22 }, (_, i) => (
                      <span
                        key={i}
                        style={{
                          "--confetti-index": i,
                          left: `${(i * 47 + 7) % 100}%`,
                        }}
                      />
                    ))}
                  </div>
                </div>

                <div className="podium-section">
                  <div className="final-scoreboard-heading">
                    <Trophy size={20} />
                    <span>VINDERPODIET</span>
                  </div>
                  <div className="winner-podium">
                    {[...finalPlayers]
                      .sort((a, b) => b.score - a.score)
                      .slice(0, 3)
                      .map((player, index) => (
                        <div
                          className={`podium-place podium-place-${index + 1}`}
                          key={player.id}
                        >
                          <div className="podium-medal">
                            {index === 0 ? "🥇" : index === 1 ? "🥈" : "🥉"}
                          </div>
                          <strong className="podium-player-name">
                            {player.player_name}
                          </strong>
                          <span className="podium-player-points">
                            {player.score} point
                          </span>
                          <div className="podium-block">
                            <span>{index + 1}</span>
                            <small>
                              {index === 0
                                ? "1. PLADS"
                                : index === 1
                                  ? "2. PLADS"
                                  : "3. PLADS"}
                            </small>
                          </div>
                        </div>
                      ))}
                  </div>
                </div>

                {finalPlayers.length > 3 && (
                  <div className="final-scoreboard">
                    <div className="final-scoreboard-heading">
                      <Trophy size={20} />
                      <span>RESTEN AF STILLINGEN</span>
                    </div>
                    {[...finalPlayers]
                      .sort((a, b) => b.score - a.score)
                      .slice(3)
                      .map((player, index) => (
                        <div className="final-score-row" key={player.id}>
                          <span className="final-score-rank">{index + 4}.</span>
                          <span className="final-score-name">
                            {player.player_name}
                          </span>
                          <strong className="final-score-points">
                            {player.score} point
                          </strong>
                        </div>
                      ))}
                  </div>
                )}
              </>
            ) : (
              <div className="final-scoreboard">
                <p className="final-score-empty">Henter slutresultatet...</p>
              </div>
            )}

            <button
              className="secondary-button leave-button"
              onClick={leaveRoom}
            >
              <LogOut size={17} />
              TILBAGE TIL FORSIDEN
            </button>
          </div>
        </section>
      )}
    </main>
  );
}

export default App;
