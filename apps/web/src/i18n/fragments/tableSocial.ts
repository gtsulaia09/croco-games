import type { FragmentPair } from "../merge";

/**
 * Text owned by the table's social layer (Mafia first): cameras, where your voice goes, raised
 * hands, reactions, breakout rooms, the device check, the host's table switches, the rematch.
 */
export const tableSocial: FragmentPair = {
  en: {
    voice: {
      camera: "Camera",
      camOn: "Camera on",
      camOff: "Camera off",
      allowVideo: "Cameras allowed",
      paused: "Nobody can hear you right now (e.g. night for the town): your microphone and camera are paused and come back by themselves.",
      errors: {
        cam_denied: "Camera access was blocked. Allow it in your browser's site settings to be seen.",
        cam_no_device: "No camera was found.",
        cam_failed: "The camera could not be started.",
        voice_video_disabled: "Cameras are switched off at this table.",
      },
    },
    chat: {
      system: {
        room_locked: "{name} locked the table: nobody new can join",
        room_unlocked: "{name} unlocked the table",
        breakout_opened: "{name} opened {rooms} breakout room(s) for {seconds} seconds",
        breakout_closed: "The breakout rooms were closed: everyone is back at the table",
        breakout_phase_closed: "The phase changed: everyone is back at the table",
        breakout_time_up: "Time is up: everyone is back at the table",
        table_reopened: "The game is over. The table stays open for a rematch",
        host_away_changed: "The host is away: {name} is now the host",
        voice_video_on: "Cameras were switched on for this table",
        voice_video_off: "Cameras were switched off for this table",
      },
      channel: { spectators: "Spectators", breakout: "Breakout room" },
    },
    errors: {
      breakouts_disabled: "Breakout rooms are switched off at this table.",
      breakout_too_few: "A breakout room needs at least two players.",
      breakout_capacity: "That breakout room is full.",
      voice_video_disabled: "Cameras are switched off at this table.",
    },
    room: {
      tableKept: "The table stays open: get ready to play again.",
      lastGame: "Last game",
      playAgain: "Play again",
    },
  },
  ka: {
    voice: {
      camera: "კამერა",
      camOn: "კამერა ჩართულია",
      camOff: "კამერა გამორთულია",
      allowVideo: "კამერები დაშვებულია",
      paused: "ახლა შენი ხმა არავის ესმის (მაგ. ღამით ქალაქისთვის): მიკროფონი და კამერა შეჩერებულია და თავისით აღდგება.",
      errors: {
        cam_denied: "კამერაზე წვდომა დაბლოკილია. დაუშვით ის ბრაუზერის საიტის პარამეტრებში.",
        cam_no_device: "კამერა ვერ მოიძებნა.",
        cam_failed: "კამერის ჩართვა ვერ მოხერხდა.",
        voice_video_disabled: "ამ მაგიდაზე კამერები გამორთულია.",
      },
    },
    chat: {
      system: {
        room_locked: "{name}-მ მაგიდა ჩაკეტა: ახალი მოთამაშე ვეღარ შემოვა",
        room_unlocked: "{name}-მ მაგიდა გახსნა",
        breakout_opened: "{name}-მ გახსნა {rooms} ცალკე ოთახი {seconds} წამით",
        breakout_closed: "ცალკე ოთახები დაიხურა: ყველა მაგიდასთან დაბრუნდა",
        breakout_phase_closed: "ფაზა შეიცვალა: ყველა მაგიდასთან დაბრუნდა",
        breakout_time_up: "დრო ამოიწურა: ყველა მაგიდასთან დაბრუნდა",
        table_reopened: "თამაში დასრულდა. მაგიდა ღიაა რევანშისთვის",
        host_away_changed: "მასპინძელი არ არის: ახალი მასპინძელია {name}",
        voice_video_on: "ამ მაგიდაზე კამერები ჩაირთო",
        voice_video_off: "ამ მაგიდაზე კამერები გამოირთო",
      },
      channel: { spectators: "მაყურებლები", breakout: "ცალკე ოთახი" },
    },
    errors: {
      breakouts_disabled: "ამ მაგიდაზე ცალკე ოთახები გამორთულია.",
      breakout_too_few: "ცალკე ოთახს სულ მცირე ორი მოთამაშე სჭირდება.",
      breakout_capacity: "ეს ოთახი სავსეა.",
      voice_video_disabled: "ამ მაგიდაზე კამერები გამორთულია.",
    },
    room: {
      tableKept: "მაგიდა ღია რჩება: მოემზადე ახალი თამაშისთვის.",
      lastGame: "ბოლო თამაში",
      playAgain: "კიდევ ვითამაშოთ",
    },
  },
};
