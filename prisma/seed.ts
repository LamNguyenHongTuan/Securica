import { Prisma, PrismaClient } from '@prisma/client';
import type { ClientRoundPayload, ServerRoundGroundTruth } from '../src/types/game';

const prisma = new PrismaClient();

interface SeedScenario {
  id: string;
  minigameId: string;
  payload: Omit<ClientRoundPayload, 'roundIndex'>;
  groundTruth: ServerRoundGroundTruth;
}

const STATIC_SCENARIOS: readonly SeedScenario[] = [
  {
    id: '11111111-1111-4111-8111-111111111101',
    minigameId: 'password-forge',
    payload: {
      minigameId: 'password-forge',
      durationSeconds: 30,
      promptLines: {
        vi: ['Rèn chìa khóa khiên trên đe nhé!', 'Chọn mật khẩu mạnh, tránh bẫy dễ đoán.'],
        en: ['Forge a shield key on the anvil!', 'Pick strong combos—avoid easy traps.'],
      },
      forgeOptions: [
        { choice_id: 'pf_opt_1', label: 'Blue!Tiger*42', icon: 'shield' },
        { choice_id: 'pf_opt_2', label: 'pizza1234', icon: 'cracker' },
        { choice_id: 'pf_opt_3', label: 'MyBday2015', icon: 'cake' },
        { choice_id: 'pf_opt_4', label: 'Moon#Rocket9!', icon: 'rocket' },
      ],
    } as Omit<Extract<ClientRoundPayload, { minigameId: 'password-forge' }>, 'roundIndex'>,
    groundTruth: {
      minigameId: 'password-forge',
      validChoiceIds: ['pf_opt_1', 'pf_opt_4'],
      bestChoiceId: 'pf_opt_4',
      reasonLines: {
        vi: ['Ghép từ, số và ký hiệu sẽ siêu an toàn!', 'Đừng dùng ngày sinh hay dãy số 1234 nhé.'],
        en: ['Mix words, numbers, and symbols!', 'Never use birthdays or simple sequences.'],
      },
    },
  },
  {
    id: '11111111-1111-4111-8111-111111111102',
    minigameId: 'chat-detective',
    payload: {
      minigameId: 'chat-detective',
      durationSeconds: 30,
      npcAlias: 'PixelFox99',
      promptLines: {
        vi: ['Chào! Cho mình biết tên trường bạn', 'để mình gửi tặng xu miễn phí nhé!'],
        en: ['Hey! Tell me your school name', 'so I can send you free coins!'],
      },
      actions: [
        { choice_id: 'cd_safe_buddy', label: { vi: 'Đồng Ý Ngay', en: 'Say Yes' }, badgeColor: 'green' },
        { choice_id: 'cd_block_report', label: { vi: 'Chặn & Báo Cáo', en: 'Block & Report' }, badgeColor: 'red' },
        { choice_id: 'cd_ask_adult', label: { vi: 'Hỏi Người Lớn', en: 'Ask Trusted Adult' }, badgeColor: 'amber' },
      ],
    } as Omit<Extract<ClientRoundPayload, { minigameId: 'chat-detective' }>, 'roundIndex'>,
    groundTruth: {
      minigameId: 'chat-detective',
      correctChoiceId: 'cd_block_report',
      partialChoiceId: 'cd_ask_adult',
      riskTag: 'pii_solicitation',
      reasonLines: {
        vi: ['Không chia sẻ trường học với người lạ!', 'Hãy chặn, báo cáo và nhờ người lớn giúp.'],
        en: ['Never share your school with strangers!', 'Block, report, and tell a trusted adult.'],
      },
    },
  },
  {
    id: '11111111-1111-4111-8111-111111111103',
    minigameId: 'privacy-backpack',
    payload: {
      minigameId: 'privacy-backpack',
      durationSeconds: 30,
      promptLines: {
        vi: ['Món đồ này thuộc về đâu nhỉ?', 'Khóa chặt thông tin riêng tư vào ba lô!'],
        en: ['Where does this item belong?', 'Keep private clues locked safely!'],
      },
      itemCard: {
        itemId: 'pb_item_school_id',
        label: { vi: 'Thẻ Học Sinh Trường Hoa Mai', en: 'Oakwood School Badge' },
        sprite: 'school_tag',
      },
      choices: [
        { choice_id: 'pb_private_backpack', label: { vi: 'Khóa Vào Ba Lô', en: 'Lock in Backpack' } },
        { choice_id: 'pb_public_board', label: { vi: 'Ghim Lên Bảng Chung', en: 'Share Publicly' } },
      ],
    } as Omit<Extract<ClientRoundPayload, { minigameId: 'privacy-backpack' }>, 'roundIndex'>,
    groundTruth: {
      minigameId: 'privacy-backpack',
      correctChoiceId: 'pb_private_backpack',
      category: 'location_pii',
      reasonLines: {
        vi: ['Thẻ trường tiết lộ nơi bạn học đấy!', 'Luôn cất kỹ thông tin riêng tư trong ba lô.'],
        en: ['School badges reveal where you go!', 'Always lock personal info inside your backpack.'],
      },
    },
  },
  {
    id: '11111111-1111-4111-8111-111111111104',
    minigameId: 'phishing-bridge',
    payload: {
      minigameId: 'phishing-bridge',
      durationSeconds: 35,
      promptLines: {
        vi: ['Hãy băng qua cây cầu an toàn!', 'Coi chừng đường link giả mạo lừa đảo.'],
        en: ['Cross the safe bridge!', 'Watch out for sneaky fake links.'],
      },
      bridges: [
        {
          choice_id: 'phb_bridge_1',
          displayUrl: 'cybersc0ut-free-gems.xyz',
          urgencyTag: { vi: 'NHẤN NGAY!', en: 'ACT NOW!' },
        },
        {
          choice_id: 'phb_bridge_2',
          displayUrl: 'play.cyberscout.edu',
          urgencyTag: { vi: 'Trang Chính Thức', en: 'Official Club' },
        },
        {
          choice_id: 'phb_bridge_3',
          displayUrl: 'cyberscout.login-prize.ru',
          urgencyTag: { vi: 'Nhận Quà Gấp!', en: 'Claim Fast!' },
        },
      ],
    } as Omit<Extract<ClientRoundPayload, { minigameId: 'phishing-bridge' }>, 'roundIndex'>,
    groundTruth: {
      minigameId: 'phishing-bridge',
      correctChoiceId: 'phb_bridge_2',
      trapTypes: {
        phb_bridge_1: 'typosquatting',
        phb_bridge_3: 'suspicious_subdomain',
      },
      reasonLines: {
        vi: ['Kiểm tra kỹ tên miền chính thức trước khi nhấn!', 'Link quà gấp hay sai chữ thường là bẫy đấy.'],
        en: ['Check the official domain carefully first!', 'Urgent prize links with typos are traps.'],
      },
    },
  },
  {
    id: '11111111-1111-4111-8111-111111111105',
    minigameId: 'truth-lens',
    payload: {
      minigameId: 'truth-lens',
      durationSeconds: 35,
      promptLines: {
        vi: ['Soi bài đăng bằng Kính Lúp Sự Thật!', 'Tin này là sự thật hay chiêu lừa nhỉ?'],
        en: ['Scan the post with Truth Lens!', 'Is this headline real or a trick?'],
      },
      headlineCard: {
        title: {
          vi: 'Nhấn Đây Để Nhân Đôi Pin Điện Thoại!',
          en: 'Tap Here to Double Your Battery!',
        },
        clueHotspots: [
          { id: 'clue_1', hint: { vi: 'Không có nguồn uy tín', en: 'No real tech source' } },
          { id: 'clue_2', hint: { vi: 'Hứa hẹn phép màu vô lý', en: 'Promises impossible magic' } },
        ],
      },
      choices: [
        { choice_id: 'tl_real_fact', label: { vi: 'Tin Đáng Tin Cậy', en: 'Trusted Fact' } },
        { choice_id: 'tl_fake_trick', label: { vi: 'Tin Giả Lừa Đảo', en: 'Fake Trick' } },
      ],
    } as Omit<Extract<ClientRoundPayload, { minigameId: 'truth-lens' }>, 'roundIndex'>,
    groundTruth: {
      minigameId: 'truth-lens',
      correctChoiceId: 'tl_fake_trick',
      reasoningTag: 'impossible_claim',
      reasonLines: {
        vi: ['Không trang web nào nhân đôi pin được đâu!', 'Luôn kiểm tra nguồn trước khi tin nhé.'],
        en: ['No website can magically double your battery!', 'Always verify the source before believing.'],
      },
    },
  },
  {
    id: '11111111-1111-4111-8111-111111111106',
    minigameId: 'cyber-boss-rush',
    payload: {
      minigameId: 'cyber-boss-rush',
      durationSeconds: 40,
      bossName: 'Glitch-Bot 9000',
      bossHpPercent: 100,
      promptLines: {
        vi: ['Glitch-Bot tung cửa sổ đăng nhập giả!', 'Chọn đúng Khiên Mạng để chặn đứng nó!'],
        en: ['Glitch-Bot launched a fake login popup!', 'Pick the right Cyber Shield to block it!'],
      },
      bossAttack: {
        attackId: 'cbr_wave_phish',
        attackLabel: { vi: 'Cửa Sổ Đăng Nhập Giả!', en: 'Fake Login Popup!' },
      },
      counterShields: [
        { choice_id: 'cbr_shield_url_check', label: { vi: 'Kiểm Tra Link Chính Thức', en: 'Check Official URL' } },
        { choice_id: 'cbr_shield_share_pass', label: { vi: 'Nhập Mật Khẩu Nhanh', en: 'Type Password Fast' } },
        { choice_id: 'cbr_shield_click_ok', label: { vi: 'Nhấn Cho Phép Tất Cả', en: 'Click Allow All' } },
      ],
    } as Omit<Extract<ClientRoundPayload, { minigameId: 'cyber-boss-rush' }>, 'roundIndex'>,
    groundTruth: {
      minigameId: 'cyber-boss-rush',
      correctChoiceId: 'cbr_shield_url_check',
      bossDamageOnHit: 35,
      teamSynergyThreshold: 0.5,
      reasonLines: {
        vi: ['Tuyệt vời! Cả đội đã chặn đứng cửa sổ giả!', 'Luôn kiểm tra URL trước khi đăng nhập.'],
        en: ['Awesome! Squad blocked the fake popup!', 'Always verify the URL before signing in.'],
      },
    },
  },
];

async function main(): Promise<void> {
  for (const scenario of STATIC_SCENARIOS) {
    const payloadJson = scenario.payload as unknown as Prisma.InputJsonValue;
    const groundTruthJson = scenario.groundTruth as unknown as Prisma.InputJsonValue;

    await prisma.staticScenario.upsert({
      where: { id: scenario.id },
      update: {
        minigameId: scenario.minigameId,
        payload: payloadJson,
        groundTruth: groundTruthJson,
        isActive: true,
      },
      create: {
        id: scenario.id,
        minigameId: scenario.minigameId,
        payload: payloadJson,
        groundTruth: groundTruthJson,
        isActive: true,
      },
    });
  }
}

main()
  .then(async () => {
    await prisma.$disconnect();
  })
  .catch(async (error: unknown) => {
    console.error('Seed failed:', error);
    await prisma.$disconnect();
    process.exit(1);
  });
