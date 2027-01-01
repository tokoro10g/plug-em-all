import {
  DESK_SURFACE_OBSTACLE_ID,
  isSwitchObstacleId,
  STRIP_BODY_OBSTACLE_ID,
  STRIP_CORD_OBSTACLE_ID,
} from './collision';
import { formatTimeMs } from './gameState';
import type { StorageLike } from './storage';
import type { ClearRank, IssueCode, StageDefinition } from './types';

export type Language = 'ja' | 'en';

const LANG_STORAGE_KEY = 'plug-em-all.lang.v1';

function getDefaultStorage(): StorageLike | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    // Ignore restricted storage errors
  }
  return null;
}

export function loadLanguage(
  storage: StorageLike | null = getDefaultStorage(),
  navigatorLang?: string
): Language {
  if (storage) {
    try {
      const saved = storage.getItem(LANG_STORAGE_KEY);
      if (saved === 'ja' || saved === 'en') return saved;
    } catch {
      // Ignore
    }
  }
  const browserLang =
    navigatorLang ?? (typeof navigator !== 'undefined' ? navigator.language : 'ja');
  return browserLang.toLowerCase().startsWith('ja') ? 'ja' : 'en';
}

export function saveLanguage(
  lang: Language,
  storage: StorageLike | null = getDefaultStorage()
): void {
  if (!storage) return;
  try {
    storage.setItem(LANG_STORAGE_KEY, lang);
  } catch {
    // Ignore
  }
}

interface TutorialStepCopy {
  badge: string;
  title: string;
  desc: string;
}

export interface UIStrings {
  pageTitle: string;
  titleKicker: string;
  titleSubtitle: string;
  playButton: string;
  tutorialButton: string;
  tutorialHeader: string;
  tutorialReplay: string;
  tutorialPlayNow: string;
  tutorialDoneKicker: string;
  tutorialDoneHeading: string;
  tutorialDoneDesc: string;
  tutorialDoneReplay: string;
  tutorialDoneTitle: string;
  tutorialSteps: TutorialStepCopy[];
  titleHint: string;
  notCleared: string;
  bestTimeLabel: string;
  clearCount: (count: number) => string;
  refMovesShort: (moves: number) => string;
  hudMoves: (moves: number) => string;
  hudMovesTooltip: string;
  resetTooltip: string;
  cameraTooltip: string;
  settingsTooltip: string;
  settingsHeading: string;
  settingsCloseBtn: string;
  soundToggleLabel: string;
  hapticsToggleLabel: string;
  feedbackSettingsGroup: string;
  homeTooltip: string;
  hintTooltip: string;
  hintSearching: string;
  hintPlace: string;
  hintMove: string;
  hintUnavailable: string;
  hintTimeout: string;
  hintError: string;
  hintOffscreen: string;
  returnResult: string;
  peekShowResult: string;
  resultKicker: string;
  stageClearHeading: (num: number) => string;
  clearTimeLabel: string;
  newBestBadge: string;
  newBestImproved: (diffFormatted: string) => string;
  firstClearSaved: string;
  bestSub: (bestFormatted: string) => string;
  refMovesLabel: string;
  movesDetail: (drags: number, taps: number) => string;
  bonusNoMistake: string;
  bonusNoReset: string;
  bonusDirectUsb: (count: number) => string;
  secretMonochromeFaces: string;
  shareLabel: string;
  shareWithImageBtn: string;
  shareImageCopied: string;
  copyLabel: string;
  copiedLabel: string;
  nextStageBtn: string;
  retryBtn: string;
  saveShotBtn: string;
  inspectBtn: string;
  titleBtn: string;
  defaultConflict: string;
  // Title, HUD, and loading
  titleStageHint: string;
  stageSelectTabs: string;
  stageSelectStages: string;
  stageSelectUnlocked: string;
  stageScrollUp: string;
  stageScrollDown: string;
  titleRandomBtn: string;
  titleStatsBtn: string;
  titleCreditBtn: string;
  creditOfficial: string;
  creditDeveloper: string;
  creditSupport: string;
  creditLicenses: string;
  stageLockedStatus: (prevStageNum: number) => string;
  loadingLabel: string;
  rankTimeLimits: string;
  zoomInTooltip: string;
  zoomOutTooltip: string;
  // Opening / landing gate
  gateTapToStart: string;
  // Title peek controls
  peekBoardLabel: string;
  peekReturnLabel: string;
  peekShowTitle: string;
  peekBoard: string;
  peekReroll: string;
  peekSavePng: string;
  // Daily bar
  dailyTitle: string;
  dailyScrollUp: string;
  dailyScrollDown: string;
  dailyPreparing: string;
  dailyUnavailable: string;
  dailyRate: (ratePct: string) => string;
  // Daily unlock notice
  dailyUnlockHeading: string;
  dailyUnlockDesc: (stageCount: number) => string;
  dailyUnlockPlayBtn: string;
  dailyUnlockCloseBtn: string;
  // Shared link gate
  sharedGateStage1Heading: string;
  sharedGateStage1Desc: string;
  sharedGateDailyHeading: (label: string) => string;
  sharedGateRandomHeading: (label: string) => string;
  sharedGateAdvancedDesc: (stageCount: number) => string;
  sharedGateProgress: (cleared: number, total: number) => string;
  sharedGateWatchTutorialBtn: string;
  sharedGatePlayStagesBtn: (stageCount: number) => string;
  sharedGatePlayAnywayBtn: string;
  // Confirm modal
  confirmResetDataHeading: string;
  confirmResetDataDesc: string;
  confirmResetDataYes: string;
  confirmCancel: string;
  confirmHomeHeading: string;
  confirmHomeDesc: string;
  confirmHomeYes: string;
  confirmKeepPlaying: string;
  confirmResetBoardHeading: string;
  confirmResetBoardDesc: string;
  confirmResetBoardYes: string;
  // Stats modal
  statsHeading: string;
  statsAchTitle: string;
  statsCloseBtn: string;
  statsResetBtn: string;
  statsTotalClears: string;
  statsTotalTime: string;
  statsTotalTaps: string;
  statsTotalDrags: string;
  statsTotalCollisions: string;
  statsTotalUsbWrongWay: string;
  statsTotalResets: string;
  statsTotalHints: string;
  statsCountSuffix: string;
  // Result card renderer
  resultCardBrand: string;
  resultCardSpoilerFree: string;
  // Short issue pin badges
  pinNoGround: string;
  pinFlipUsb: string;
  pinRotate: string;
  pinWrongPort: string;
  pinDesk: string;
  pinStrip: string;
  pinCord: string;
  pinSwitch: string;
  pinBlocked: string;
  pinOverlap: string;
  pinIssue: string;
  // Shared stage metadata formatters
  difficultyLabel: (stars: string, suffix?: string) => string;
  randomStageTitle: (seed: string) => string;
  dailyStageTitle: (dateKey: string) => string;
}

const STRINGS: Record<Language, UIStrings> = {
  ja: {
    pageTitle: "Plug 'Em All! — 全部挿したい！",
    titleKicker: '3D POWER STRIP PUZZLE',
    titleSubtitle: '全部挿したい！',
    playButton: '▶ スタート',
    tutorialButton: '📖 チュートリアル',
    tutorialHeader: 'TUTORIAL',
    tutorialReplay: '↺ もう一度',
    tutorialPlayNow: '▶ プレイする',
    tutorialDoneKicker: 'TUTORIAL COMPLETE!',
    tutorialDoneHeading: 'チュートリアル完了！',
    tutorialDoneDesc: '基本操作はバッチリです！\nさっそく全部挿してみましょう。',
    tutorialDoneReplay: '↺ もう一度',
    tutorialDoneTitle: '🏠 タイトルに戻る',
    tutorialSteps: [
      {
        badge: '1 / 6  ドラッグ',
        title: 'ドラッグして挿し込む',
        desc: 'プラグを掴んで、対応するコンセントやUSB口へドロップ！外へ伸びるケーブルを全部つなげばクリア（空きポートや未使用アダプターがあってもOK）。',
      },
      {
        badge: '2 / 6  干渉チェック',
        title: 'ぶつかると赤く警告',
        desc: 'スイッチや隣のプラグ・ケーブルに当たるとNG。空いている穴へ逃がそう！',
      },
      {
        badge: '3 / 6  タップ回転',
        title: 'タップで90°ずつ回転',
        desc: 'プラグをタップすると90°回転！向きを180°変えるだけで干渉を避けられることも。',
      },
      {
        badge: '4 / 6  USB & 充電器',
        title: 'USBの引き抜き・裏表・付け替え',
        desc: 'USBコネクタだけ抜いて直挿しや別充電器への付け替えOK！裏表が逆ならタップで反転。',
      },
      {
        badge: '5 / 6  ヒント',
        title: '困ったら 💡 ヒント',
        desc: '右下の 💡 で次の一手を表示！緑の半透明と同じ場所・向きに合わせよう。使うと回数が記録されます。',
      },
      {
        badge: '6 / 6  リセット & 視点',
        title: '↺ リセットと視点回転',
        desc: '右下の ↺（またはEsc）で盤面をリセット！空白ドラッグで視点も回せます。',
      },
    ],
    titleHint: 'ドラッグで挿抜 ・ タップで90°回転 ・ 空白ドラッグで視点回転',
    notCleared: '未クリア',
    bestTimeLabel: 'BEST TIME',
    clearCount: (n) => `CLEAR (${n}回)`,
    refMovesShort: (m) => `${m}手`,
    hudMoves: (m) => `${m}手`,
    hudMovesTooltip: '手数（ドラッグ＋タップ回数）',
    resetTooltip: '盤面をリセット (Esc)',
    hintTooltip: 'ヒント',
    hintSearching: 'ヒントを探しています…（もう一度押すと中止）',
    hintPlace: '💡 のパーツを ▼ へ。緑のシルエットに向きを合わせてください。',
    hintMove: '💡 のパーツを抜くか、回転してください。',
    hintUnavailable: '1つ動かすだけでは解けません。配置を見直してください。',
    hintTimeout: 'ヒントの検索に時間がかかりすぎました。',
    hintError: 'ヒントを取得できませんでした。',
    hintOffscreen: 'ズームアウトするか視点を動かしてください。',
    cameraTooltip: '視点を戻す',
    settingsTooltip: '設定',
    settingsHeading: '設定',
    settingsCloseBtn: '閉じる',
    soundToggleLabel: 'サウンド',
    hapticsToggleLabel: '振動',
    feedbackSettingsGroup: 'サウンド・振動設定',
    homeTooltip: 'タイトル画面へ',
    returnResult: '🏆 リザルトへ',
    peekShowResult: 'リザルトに戻る',
    resultKicker: 'ALL PLUGGED IN!',
    stageClearHeading: (num) => `STAGE ${num} CLEAR`,
    clearTimeLabel: 'CLEAR TIME',
    newBestBadge: '🏆 NEW BEST!',
    newBestImproved: (diff) => `自己ベスト更新！ (-${diff})`,
    firstClearSaved: '初クリア記録を保存しました',
    bestSub: (best) => `BEST ${best}`,
    refMovesLabel: '手数',
    movesDetail: (drags, taps) => `(ドラッグ ${drags} / タップ ${taps})`,
    bonusNoMistake: '✨ ミスゼロ',
    bonusNoReset: '🔥 ノーリセット',
    bonusDirectUsb: (c) => `🔌 USB直挿し ×${c}`,
    secretMonochromeFaces: '🎨 全面カラー統一',
    shareLabel: '結果をシェア',
    shareWithImageBtn: '📤 スクショ付きでシェア',
    shareImageCopied: '✓ 画像コピー済 (Ctrl+Vで貼付)',
    copyLabel: '📋 コピー',
    copiedLabel: '✓ コピー済',
    nextStageBtn: '▶ 次のステージへ',
    retryBtn: '⚡ もう一度挑戦',
    saveShotBtn: '📸 保存',
    inspectBtn: '👀 盤面',
    titleBtn: '🏠 タイトル',
    defaultConflict: '物理的に干渉しています',
    titleStageHint: 'ステージをタップしてスタート',
    stageSelectTabs: 'ステージ選択',
    stageSelectStages: 'ステージ',
    stageSelectUnlocked: 'チャレンジ',
    stageScrollUp: 'ステージを上にスクロール',
    stageScrollDown: 'ステージを下にスクロール',
    titleRandomBtn: '🎲 ランダム生成',
    titleStatsBtn: '📊 プレイ統計',
    titleCreditBtn: 'クレジット',
    creditOfficial: '公式アカウント',
    creditDeveloper: '開発者',
    creditSupport: 'Ko-fiで応援',
    creditLicenses: 'オープンソースのライセンス',
    stageLockedStatus: (n) => `STAGE ${n} クリアで開放`,
    loadingLabel: 'ロード中…',
    rankTimeLimits: 'ランクの制限時間',
    zoomInTooltip: 'ズームイン',
    zoomOutTooltip: 'ズームアウト',
    gateTapToStart: 'タップしてスタート',
    peekBoardLabel: '盤面を見る',
    peekReturnLabel: '戻る',
    peekShowTitle: 'タイトルに戻る',
    peekBoard: '背景の盤面を見る',
    peekReroll: 'ランダムに組み直す',
    peekSavePng: '高画質画像を保存',
    dailyTitle: '📅 デイリーチャレンジ',
    dailyScrollUp: 'デイリーを上にスクロール',
    dailyScrollDown: 'デイリーを下にスクロール',
    dailyPreparing: '準備中...',
    dailyUnavailable: '利用できません',
    dailyRate: (ratePct) => `正解率 ${ratePct}%`,
    dailyUnlockHeading: '🎉 デイリーが解放されました！',
    dailyUnlockDesc: (n) => `全${n}ステージクリアおめでとうございます！毎日新しい応用パズルに挑戦できます。`,
    dailyUnlockPlayBtn: '📅 本日のデイリーを遊ぶ',
    dailyUnlockCloseBtn: 'とじる',
    sharedGateStage1Heading: '⚡ STAGE 1 をはじめる前に',
    sharedGateStage1Desc: 'はじめてのプレイですか？まずは短いチュートリアルで基本操作を確認するのがおすすめです！',
    sharedGateDailyHeading: (label) => `📅 デイリー ${label}`,
    sharedGateRandomHeading: (label) => `🎲 ランダム #${label}`,
    sharedGateAdvancedDesc: (n) => `デイリー／ランダムは応用パズルです！まずはチュートリアルと全${n}ステージのクリアをおすすめします。`,
    sharedGateProgress: (cleared, total) => `クリア状況: ${cleared} / ${total}`,
    sharedGateWatchTutorialBtn: '📖 チュートリアルを見る',
    sharedGatePlayStagesBtn: (n) => `⚡ 全${n}ステージを遊ぶ`,
    sharedGatePlayAnywayBtn: 'それでもすぐプレイする',
    confirmResetDataHeading: 'データをリセット？',
    confirmResetDataDesc: 'これまでのクリア記録・ベストタイム・プレイ統計・アチーブメントがすべて消去されます。',
    confirmResetDataYes: '消去する',
    confirmCancel: 'やめる',
    confirmHomeHeading: 'タイトルに戻る？',
    confirmHomeDesc: '現在のプレイ状態は保存されません。',
    confirmHomeYes: 'タイトルに戻る',
    confirmKeepPlaying: 'ステージを続ける',
    confirmResetBoardHeading: '盤面をリセット？',
    confirmResetBoardDesc: 'プラグとアダプターを初期位置に戻します。タイマーと手数はそのまま続きます。',
    confirmResetBoardYes: 'リセット',
    statsHeading: 'プレイ統計',
    statsAchTitle: '特殊アチーブメント達成回数',
    statsCloseBtn: '閉じる',
    statsResetBtn: '🗑 データをリセット',
    statsTotalClears: '総クリア回数',
    statsTotalTime: '総クリア時間',
    statsTotalTaps: 'タップ（回転）',
    statsTotalDrags: 'ドラッグ回数',
    statsTotalCollisions: '干渉回数',
    statsTotalUsbWrongWay: 'USB裏表ミス',
    statsTotalResets: 'リセット回数',
    statsTotalHints: 'ヒント使用回数',
    statsCountSuffix: '回',
    resultCardBrand: "PLUG 'EM ALL! — 全部挿したい！",
    resultCardSpoilerFree: '🙈 ネタバレ防止',
    pinNoGround: 'アース穴なし',
    pinFlipUsb: 'USB裏表',
    pinRotate: '向き違い',
    pinWrongPort: '端子違い',
    pinDesk: '机と干渉',
    pinStrip: 'タップ干渉',
    pinCord: '元線干渉',
    pinSwitch: 'スイッチ干渉',
    pinBlocked: '障害物干渉',
    pinOverlap: '隣と干渉',
    pinIssue: '干渉',
    difficultyLabel: (stars, suffix = '') => `難易度: ${stars}${suffix}`,
    randomStageTitle: (seed) => `ランダム #${seed}`,
    dailyStageTitle: (dateKey) => `デイリー ${dateKey}`,
  },
  en: {
    pageTitle: "Plug 'Em All! — 3D Power Strip Puzzle",
    titleKicker: '3D POWER STRIP PUZZLE',
    titleSubtitle: '',
    playButton: '▶ PLAY',
    tutorialButton: '📖 Tutorial',
    tutorialHeader: 'TUTORIAL',
    tutorialReplay: '↺ Replay',
    tutorialPlayNow: '▶ Play Now',
    tutorialDoneKicker: 'TUTORIAL COMPLETE!',
    tutorialDoneHeading: 'Tutorial Complete!',
    tutorialDoneDesc: "You've got the basics down — ready to plug 'em all in!",
    tutorialDoneReplay: '↺ Replay',
    tutorialDoneTitle: '🏠 Back to Title',
    tutorialSteps: [
      {
        badge: '1 / 6  DRAG',
        title: 'Drag & Drop to Plug In',
        desc: 'Grab any plug and drop it onto a matching AC outlet or USB port! Connect all outward-extending cables to clear (unused ports or adapters are OK).',
      },
      {
        badge: '2 / 6  COLLISION',
        title: 'Avoid Physical Interference',
        desc: 'Red glow means it hits a switch, plug, or cable. Move it to a clear spot!',
      },
      {
        badge: '3 / 6  TAP ROTATE',
        title: 'Tap to Rotate 90°',
        desc: 'Tap a plug to spin it 90°. Flipping an offset brick 180° often clears tight spaces!',
      },
      {
        badge: '4 / 6  USB & CHARGERS',
        title: 'Unplug, Flip & Reuse USB Bricks',
        desc: 'Pull just the USB connector to plug directly or swap bricks! Tap twice if upside-down.',
      },
      {
        badge: '5 / 6  HINT',
        title: 'Stuck? Tap 💡',
        desc: 'It shows one next move: match the green ghost’s spot and direction. Hints used are counted.',
      },
      {
        badge: '6 / 6  RESET & ORBIT',
        title: '↺ Reset & Camera Orbit',
        desc: 'Hit ↺ (or Esc) anytime to reset the board! Drag empty space to orbit the view.',
      },
    ],
    titleHint: 'Drag to plug/unplug · Tap to rotate 90° · Drag empty space to orbit',
    notCleared: 'Not Cleared',
    bestTimeLabel: 'BEST TIME',
    clearCount: (n) => `CLEARED (${n}x)`,
    refMovesShort: (m) => `${m} ${m === 1 ? 'move' : 'moves'}`,
    hudMoves: (m) => `${m} ${m === 1 ? 'move' : 'moves'}`,
    hudMovesTooltip: 'Moves (drags + taps)',
    resetTooltip: 'Reset Board (Esc)',
    hintTooltip: 'Hint',
    hintSearching: 'Finding a hint… (tap again to cancel)',
    hintPlace: 'Move 💡 to ▼ and match the green ghost.',
    hintMove: 'Unplug or rotate the 💡 piece.',
    hintUnavailable: 'Moving one piece is not enough. Rearrange the board.',
    hintTimeout: 'The hint search took too long.',
    hintError: 'Could not find a hint.',
    hintOffscreen: 'Zoom out or move the camera to see the markers.',
    cameraTooltip: 'Reset Camera',
    settingsTooltip: 'Settings',
    settingsHeading: 'Settings',
    settingsCloseBtn: 'Close',
    soundToggleLabel: 'Sound',
    hapticsToggleLabel: 'Haptics',
    feedbackSettingsGroup: 'Sound and haptics settings',
    homeTooltip: 'Title Screen',
    returnResult: '🏆 Results',
    peekShowResult: 'Return to results',
    resultKicker: 'ALL PLUGGED IN!',
    stageClearHeading: (num) => `STAGE ${num} CLEAR`,
    clearTimeLabel: 'CLEAR TIME',
    newBestBadge: '🏆 NEW BEST!',
    newBestImproved: (diff) => `New Personal Best! (-${diff})`,
    firstClearSaved: 'First clear saved!',
    bestSub: (best) => `BEST ${best}`,
    refMovesLabel: 'Moves',
    movesDetail: (drags, taps) => `(${drags} drags / ${taps} taps)`,
    bonusNoMistake: '✨ No Mistakes',
    bonusNoReset: '🔥 No Resets',
    bonusDirectUsb: (c) => `🔌 Direct USB ×${c}`,
    secretMonochromeFaces: '🎨 Monochrome Faces',
    shareLabel: 'Share Result',
    shareWithImageBtn: '📤 Share with Screenshot',
    shareImageCopied: '✓ Image Copied (Ctrl+V)',
    copyLabel: '📋 Copy',
    copiedLabel: '✓ Copied!',
    nextStageBtn: '▶ Next Stage',
    retryBtn: '⚡ Play Again',
    saveShotBtn: '📸 Save',
    inspectBtn: '👀 Board',
    titleBtn: '🏠 Title',
    defaultConflict: 'Physical interference detected',
    titleStageHint: 'Tap a stage to start',
    stageSelectTabs: 'Stage selection',
    stageSelectStages: 'Stages',
    stageSelectUnlocked: 'Challenges',
    stageScrollUp: 'Scroll stages up',
    stageScrollDown: 'Scroll stages down',
    titleRandomBtn: '🎲 Random Stage',
    titleStatsBtn: '📊 Stats',
    titleCreditBtn: 'Credits',
    creditOfficial: 'Official accounts',
    creditDeveloper: 'Developer',
    creditSupport: 'Support on Ko-fi',
    creditLicenses: 'Open-source licenses',
    stageLockedStatus: (n) => `Clear Stage ${n} to unlock`,
    loadingLabel: 'Loading...',
    rankTimeLimits: 'Rank time limits',
    zoomInTooltip: 'Zoom in',
    zoomOutTooltip: 'Zoom out',
    gateTapToStart: 'Tap to Start',
    peekBoardLabel: 'Peek board',
    peekReturnLabel: 'Return',
    peekShowTitle: 'Return to title',
    peekBoard: 'Peek board',
    peekReroll: 'Reroll & assemble',
    peekSavePng: 'Save hi-res PNG',
    dailyTitle: '📅 Daily Challenge',
    dailyScrollUp: 'Scroll daily challenges up',
    dailyScrollDown: 'Scroll daily challenges down',
    dailyPreparing: 'Preparing...',
    dailyUnavailable: 'Unavailable',
    dailyRate: (ratePct) => `${ratePct}%`,
    dailyUnlockHeading: '🎉 Daily Challenge Unlocked!',
    dailyUnlockDesc: (n) => `Congrats on clearing all ${n} stages! Try a brand-new challenge every day.`,
    dailyUnlockPlayBtn: "📅 Play Today's Daily",
    dailyUnlockCloseBtn: 'Close',
    sharedGateStage1Heading: '⚡ Before STAGE 1',
    sharedGateStage1Desc: 'First time playing? We recommend watching the short tutorial first to learn the basics!',
    sharedGateDailyHeading: (label) => `📅 Daily ${label}`,
    sharedGateRandomHeading: (label) => `🎲 Random #${label}`,
    sharedGateAdvancedDesc: (n) => `Daily & Random challenges are advanced puzzles! We recommend watching the tutorial and clearing all ${n} stages first.`,
    sharedGateProgress: (cleared, total) => `Cleared: ${cleared} / ${total}`,
    sharedGateWatchTutorialBtn: '📖 Watch Tutorial',
    sharedGatePlayStagesBtn: (n) => `⚡ Play the ${n} Stages`,
    sharedGatePlayAnywayBtn: 'Play Anyway',
    confirmResetDataHeading: 'Reset All Data?',
    confirmResetDataDesc: 'All cleared stages, best times, stats, and achievements will be permanently erased.',
    confirmResetDataYes: 'Reset',
    confirmCancel: 'Cancel',
    confirmHomeHeading: 'Return to Title?',
    confirmHomeDesc: 'Your current progress on this board will be lost.',
    confirmHomeYes: 'Return to Title',
    confirmKeepPlaying: 'Keep Playing',
    confirmResetBoardHeading: 'Reset Board?',
    confirmResetBoardDesc: 'Return all plugs and adapters to their starting positions. The timer and move count continue.',
    confirmResetBoardYes: 'Reset',
    statsHeading: 'Player Stats',
    statsAchTitle: 'Special Achievements',
    statsCloseBtn: 'Close',
    statsResetBtn: '🗑 Reset All Data',
    statsTotalClears: 'Total Clears',
    statsTotalTime: 'Total Time',
    statsTotalTaps: 'Taps (Rotate)',
    statsTotalDrags: 'Drags',
    statsTotalCollisions: 'Collisions',
    statsTotalUsbWrongWay: 'USB Flip Fails',
    statsTotalResets: 'Resets',
    statsTotalHints: 'Hints Used',
    statsCountSuffix: '×',
    resultCardBrand: "PLUG 'EM ALL!",
    resultCardSpoilerFree: '🙈 Spoiler Free',
    pinNoGround: 'No Ground',
    pinFlipUsb: 'Flip USB',
    pinRotate: 'Rotate',
    pinWrongPort: 'Wrong Port',
    pinDesk: 'Desk!',
    pinStrip: 'Strip!',
    pinCord: 'Cord!',
    pinSwitch: 'Switch!',
    pinBlocked: 'Blocked!',
    pinOverlap: 'Overlap',
    pinIssue: 'Issue',
    difficultyLabel: (stars, suffix = '') => `Difficulty: ${stars}${suffix}`,
    randomStageTitle: (seed) => `Random #${seed}`,
    dailyStageTitle: (dateKey) => `Daily ${dateKey}`,
  },
};

export function getStrings(lang: Language): UIStrings {
  return STRINGS[lang];
}

export function getStageDisplayTitle(stage: StageDefinition, lang: Language): string {
  const raw = lang === 'en' && stage.titleEn ? stage.titleEn : stage.title;
  return raw.replace(/^STAGE\s+\d+\s*:\s*/i, '');
}

/** Exhaustive localized warning message from typed IssueCode (no brittle Japanese substring matching). */
export function localizeIssue(
  issueCode: IssueCode | undefined,
  obstacleId: string | undefined,
  fallbackReason: string | undefined,
  lang: Language
): string {
  const isJa = lang === 'ja';
  switch (issueCode) {
    case 'no_ground_hole':
      return isJa
        ? 'この穴にはアース穴がありません（2ピン専用）'
        : '2-pin outlet only (no ground hole).';
    case 'wrong_orientation_usb_a':
      return isJa
        ? 'USB-Aの裏表が穴と逆です！タップで回転してください'
        : 'USB-A is upside down! Tap to flip it.';
    case 'wrong_orientation_3p':
      return isJa
        ? '3ピンの向きが穴と合いません！アース穴に合わせて回転してください'
        : '3-pin mismatch! Align with the ground hole.';
    case 'wrong_orientation_plug':
      return isJa
        ? 'プラグの向きが穴と合いません！タップで回転してください'
        : 'Pin orientation mismatch! Tap to rotate.';
    case 'wrong_port':
      return isJa ? '端子形状が一致しません' : 'Incompatible port type!';
    case 'obstacle_collision':
      if (obstacleId === DESK_SURFACE_OBSTACLE_ID) {
        return isJa ? '机の天板に干渉しています' : 'Hitting the desk surface!';
      }
      if (obstacleId === STRIP_BODY_OBSTACLE_ID) {
        return isJa ? '電源タップ本体に干渉しています' : 'Colliding with the power strip body!';
      }
      if (obstacleId === STRIP_CORD_OBSTACLE_ID) {
        return isJa ? '電源コードに干渉しています' : 'Colliding with the power cord!';
      }
      if (isSwitchObstacleId(obstacleId)) {
        return isJa ? 'スイッチに干渉しています' : 'Colliding with the power switch!';
      }
      if (fallbackReason && isJa) {
        return `${fallbackReason}に干渉しています`;
      }
      return isJa ? '障害物に干渉しています' : 'Colliding with an obstacle!';
    case 'entity_overlap':
      return isJa
        ? '隣のプラグ・ケーブルと物理的に干渉しています'
        : 'Colliding with a neighboring plug or cable!';
    default:
      return localizeWarningReason(fallbackReason, lang);
  }
}

/** Localize GameStateManager warning reasons cleanly for EN mode. */
export function localizeWarningReason(reason: string | undefined, lang: Language): string {
  if (!reason) return STRINGS[lang].defaultConflict;
  if (lang === 'ja') return reason;

  if (reason.includes('USB-Aの裏表')) return 'USB-A is upside down! Tap to flip it.';
  if (reason.includes('USB-Aの向き')) return 'USB-A orientation mismatch! Tap to rotate.';
  if (reason.includes('アース穴がありません')) return '2-pin outlet only (no ground hole).';
  if (reason.includes('3ピンの向き')) return '3-pin mismatch! Align with the ground hole.';
  if (reason.includes('プラグの向き') || reason.includes('ピンの向き')) {
    return 'Pin orientation mismatch! Tap to rotate.';
  }
  if (reason.includes('主電源スイッチ')) return 'Colliding with the power switch!';
  if (reason.includes('机の天板')) return 'Hitting the desk surface!';
  if (reason.includes('電源タップ本体')) return 'Colliding with the power strip body!';
  if (reason.includes('隣のプラグ')) return 'Colliding with a neighboring plug or cable!';
  if (reason.includes('端子形状')) return 'Incompatible port type!';
  if (reason.includes('AC')) return 'Plug into an AC outlet!';
  return STRINGS.en.defaultConflict;
}

export interface SharePayload {
  stage: StageDefinition;
  clearTimeMs: number;
  rank: ClearRank;
  moveCount: number;
  isNewBest: boolean;
  lang: Language;
  gameUrl: string;
}

export type SharePlatform = 'x' | 'bluesky' | 'threads' | 'line';

/** Build crisp localized share text (without trailing URL for intents that take `url` separately). */
export function buildShareMessage(payload: SharePayload): string {
  const timeStr = formatTimeMs(payload.clearTimeMs);
  const title = getStageDisplayTitle(payload.stage, payload.lang);
  if (payload.lang === 'en') {
    const moveUnit = payload.moveCount === 1 ? 'move' : 'moves';
    const bestTag = payload.isNewBest ? ' 🏆NEW BEST!' : '';
    const diffLine = payload.stage.difficultyLabelEn ? `\n${payload.stage.difficultyLabelEn}` : '';
    return `Plugged in ${title} in ${timeStr}! ⚡\nRank ${payload.rank} · ${payload.moveCount} ${moveUnit}${bestTag}${diffLine}\n#PlugEmAll`;
  }
  const bestTag = payload.isNewBest ? ' 🏆自己ベスト!' : '';
  const shareTitle = payload.stage.id.startsWith('random-') ? `${title} ` : title;
  const diffLine = payload.stage.difficultyLabelJa ? `\n${payload.stage.difficultyLabelJa}` : '';
  return `「${shareTitle}」を ${timeStr} で全部挿した！⚡\nランク${payload.rank}｜${payload.moveCount}手${bestTag}${diffLine}\n#全部挿したい #PlugEmAll`;
}

/** Build full clipboard share text including the clickable game URL. */
export function buildClipboardShareText(payload: SharePayload): string {
  return `${buildShareMessage(payload)}\n${payload.gameUrl}`;
}

/** Build 1-click web intent URL for X, Bluesky, Threads, or LINE. */
export function buildShareIntentUrl(platform: SharePlatform, payload: SharePayload): string {
  const msg = buildShareMessage(payload);
  const fullWithUrl = `${msg}\n${payload.gameUrl}`;

  switch (platform) {
    case 'x': {
      const params = new URLSearchParams({ text: msg, url: payload.gameUrl });
      return `https://twitter.com/intent/tweet?${params.toString()}`;
    }
    case 'bluesky': {
      const params = new URLSearchParams({ text: fullWithUrl });
      return `https://bsky.app/intent/compose?${params.toString()}`;
    }
    case 'threads': {
      const params = new URLSearchParams({ text: fullWithUrl });
      return `https://www.threads.net/intent/post?${params.toString()}`;
    }
    case 'line': {
      const params = new URLSearchParams({ text: fullWithUrl });
      return `https://line.me/R/share?${params.toString()}`;
    }
  }
}
