import type { BadgeId, Locale } from '@/types/game';

export interface UiDictionary {
  brandTagline: string;
  playNow: string;
  login: string;
  register: string;
  logout: string;
  usernameLabel: string;
  usernamePlaceholder: string;
  passwordLabel: string;
  passwordPlaceholder: string;
  zeroPiiReminderLine1: string;
  zeroPiiReminderLine2: string;
  submitLogin: string;
  submitRegister: string;
  switchToRegister: string;
  switchToLogin: string;
  turnstileLabel: string;
  testHumanVerify: string;
  humanVerified: string;
  lobbyTitle: string;
  lobbySubtitle: string;
  createRoomBtn: string;
  joinRoomTitle: string;
  roomCodePlaceholder: string;
  joinRoomBtn: string;
  badgesTitle: string;
  noBadgesYet: string;
  roomTitle: string;
  squadSlots: string;
  waitingForHost: string;
  startMatchBtn: string;
  leaveRoomBtn: string;
  quickEmotesTitle: string;
  onlineStatus: string;
  offlineStatus: string;
  hostTag: string;
  roundLabel: string;
  secondsLeft: string;
  submittingChoice: string;
  waitingOthers: string;
  resultsTitle: string;
  playAgainBtn: string;
  backToLobbyBtn: string;
  pointsUnit: string;
  muteLabel: string;
  unmuteLabel: string;
  switchLangLabel: string;
  genericError: string;
  loadingText: string;
  phishingCheckHint: string;
  truthLensCluesTitle: string;
  truthLensTapHint: string;
  bossFinaleBadge: string;
  bossHpLabel: string;
  squadSynergyTip: string;
  cyberHeroBossDesc: string;
  turnstileMissingConfig: string;
}

export const UI_DICTIONARY: Record<Locale, UiDictionary> = {
  vi: {
    brandTagline: 'Phiêu lưu an toàn mạng 2D cho thiếu nhi',
    playNow: 'Chơi Ngay',
    login: 'Đăng Nhập',
    register: 'Đăng Ký',
    logout: 'Thoát',
    usernameLabel: 'Biệt danh (Không dùng tên thật)',
    usernamePlaceholder: 'VD: MeoKhiên99',
    passwordLabel: 'Mật khẩu bí mật',
    passwordPlaceholder: 'Ít nhất 8 ký tự',
    zeroPiiReminderLine1: 'Chỉ dùng biệt danh vui, không ghi tên thật hay số điện thoại!',
    zeroPiiReminderLine2: 'CyberScout không bao giờ hỏi email hay thông tin cá nhân.',
    submitLogin: 'Vào Trạm Chỉ Huy',
    submitRegister: 'Tạo Biệt Danh Mới',
    switchToRegister: 'Chưa có biệt danh? Đăng ký ngay',
    switchToLogin: 'Đã có biệt danh? Đăng nhập',
    turnstileLabel: 'Xác minh bạn là người chơi thật',
    testHumanVerify: 'Xác Minh Người Chơi Thật',
    humanVerified: 'Đã xác minh an toàn!',
    lobbyTitle: 'Trạm Điều Phối CyberScout',
    lobbySubtitle: 'Tạo phòng mới hoặc nhập mã 4 số để chơi cùng bạn bè.',
    createRoomBtn: 'Tạo Phòng Mới (Tối đa 4 bạn)',
    joinRoomTitle: 'Vào Phòng Bằng Mã 4 Số',
    roomCodePlaceholder: '1234',
    joinRoomBtn: 'Vào Phòng',
    badgesTitle: 'Bộ Sưu Tập Huy Hiệu',
    noBadgesYet: 'Chơi một trận để mở khóa huy hiệu đầu tiên nhé!',
    roomTitle: 'Phòng Đội',
    squadSlots: 'Thành viên trong đội (Tối đa 4)',
    waitingForHost: 'Đang chờ đội trưởng bắt đầu trận đấu...',
    startMatchBtn: 'Bắt Đầu Trận Đấu!',
    leaveRoomBtn: 'Rời Phòng',
    quickEmotesTitle: 'Nhãn Dán Nhanh (Chỉ Biểu Cảm)',
    onlineStatus: 'Trực tuyến',
    offlineStatus: 'Đang kết nối',
    hostTag: 'Đội trưởng',
    roundLabel: 'Vòng',
    secondsLeft: 'giây',
    submittingChoice: 'Đang kiểm tra đáp án...',
    waitingOthers: 'Đã gửi! Đang chờ các bạn cùng đội...',
    resultsTitle: 'Bảng Vàng Đội CyberScout',
    playAgainBtn: 'Về Trạm Chơi Tiếp',
    backToLobbyBtn: 'Quay Lại Sảnh Chính',
    pointsUnit: 'điểm',
    muteLabel: 'Tắt âm thanh',
    unmuteLabel: 'Bật âm thanh',
    switchLangLabel: 'Đổi sang English',
    genericError: 'Có chút trục trặc, bạn thử lại nhé!',
    loadingText: 'Đang tải...',
    phishingCheckHint: 'Soi kỹ tên miền thật—né link sai chữ hay hối thúc!',
    truthLensCluesTitle: 'Đầu mối đã soi được',
    truthLensTapHint: 'Kéo kính lúp hoặc chạm đầu mối để kiểm tra!',
    bossFinaleBadge: 'VÒNG CHUNG KẾT TRÙM CUỐI',
    bossHpLabel: 'Máu Glitch-Bot',
    squadSynergyTip: 'Cả đội cùng bật khiên đúng sẽ kích hoạt sát thương cộng hưởng!',
    cyberHeroBossDesc: 'Đánh bại Glitch-Bot 9000 cùng đồng đội ở Vòng 4!',
    turnstileMissingConfig: 'Thiếu cấu hình xác minh bảo mật Turnstile.',
  },
  en: {
    brandTagline: '2D Kid-Safe Cybersecurity Adventure',
    playNow: 'Play Now',
    login: 'Log In',
    register: 'Sign Up',
    logout: 'Log Out',
    usernameLabel: 'Scout Handle (No real name)',
    usernamePlaceholder: 'e.g. CyberFox99',
    passwordLabel: 'Secret Password',
    passwordPlaceholder: 'At least 8 characters',
    zeroPiiReminderLine1: 'Pick a fun handle—never use your real name or phone number!',
    zeroPiiReminderLine2: 'CyberScout never asks for emails or private details.',
    submitLogin: 'Enter Command Deck',
    submitRegister: 'Create Scout Handle',
    switchToRegister: 'New Scout? Create a handle',
    switchToLogin: 'Already have a handle? Log in',
    turnstileLabel: 'Verify you are a real player',
    testHumanVerify: 'Verify Human Player',
    humanVerified: 'Verified safe!',
    lobbyTitle: 'CyberScout Command Lobby',
    lobbySubtitle: 'Create a squad room or enter a 4-digit code to join friends.',
    createRoomBtn: 'Create Room (Max 4 Players)',
    joinRoomTitle: 'Join Room with 4-Digit Code',
    roomCodePlaceholder: '1234',
    joinRoomBtn: 'Join Room',
    badgesTitle: 'Badge Cabinet',
    noBadgesYet: 'Play a match to unlock your first cyber badge!',
    roomTitle: 'Squad Room',
    squadSlots: 'Squad Members (Max 4)',
    waitingForHost: 'Waiting for the squad host to start the match...',
    startMatchBtn: 'Start Match!',
    leaveRoomBtn: 'Leave Room',
    quickEmotesTitle: 'Quick Stickers (Emote-Only)',
    onlineStatus: 'Online',
    offlineStatus: 'Connecting',
    hostTag: 'Host',
    roundLabel: 'Round',
    secondsLeft: 'sec',
    submittingChoice: 'Checking your choice...',
    waitingOthers: 'Locked in! Waiting for squadmates...',
    resultsTitle: 'CyberScout Squad Results',
    playAgainBtn: 'Play Another Match',
    backToLobbyBtn: 'Back to Lobby',
    pointsUnit: 'pts',
    muteLabel: 'Mute sound',
    unmuteLabel: 'Unmute sound',
    switchLangLabel: 'Switch to Tiếng Việt',
    genericError: 'Oops, something bumped! Please try again.',
    loadingText: 'Loading...',
    phishingCheckHint: 'Check the real domain—dodge typos and urgent traps!',
    truthLensCluesTitle: 'Revealed Clue Hotspots',
    truthLensTapHint: 'Drag the lens or tap clue markers to inspect!',
    bossFinaleBadge: 'ROUND 4 BOSS FINALE',
    bossHpLabel: 'Glitch-Bot HP',
    squadSynergyTip: 'Team up with counter-shields to trigger squad synergy!',
    cyberHeroBossDesc: 'Defeat Glitch-Bot 9000 with your squad in Round 4!',
    turnstileMissingConfig: 'Turnstile security verification is not configured.',
  },
};

export const BADGE_LABELS: Record<BadgeId, Record<Locale, string>> = {
  'first-match': { vi: 'Tân Binh An Toàn', en: 'First Mission' },
  'forge-master': { vi: 'Bậc Thầy Mật Khẩu', en: 'Forge Master' },
  'stranger-spotter': { vi: 'Thám Tử Tinh Anh', en: 'Stranger Spotter' },
  'privacy-guardian': { vi: 'Người Gác Bí Mật', en: 'Privacy Guardian' },
  'phish-buster': { vi: 'Dũng Sĩ Diệt Link Giả', en: 'Phish Buster' },
  'fact-finder': { vi: 'Kính Lúp Sự Thật', en: 'Fact Finder' },
  'cyber-hero-boss': { vi: 'Anh Hùng Diệt Trùm', en: 'Cyber Boss Hero' },
};
