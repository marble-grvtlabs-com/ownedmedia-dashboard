  dash.calc('accounts_latest', {
    inputs: ['accounts'],
    title: '계정별 최신 기록',
    description: '계정마다 가장 최근 기록과, 기간(10/28~12/31) 안의 누적 조회수, 전날 대비 팔로워·조회수 변화.',
    fn: (accounts) => {
      const out = [];
      for (const [account, rows] of d3.group(accounts, (r) => r.account)) {
        const s = rows.slice().sort((a, b) => a.date.localeCompare(b.date));
        const last = s[s.length - 1];
        const prev = s.length > 1 ? s[s.length - 2] : null;
        const inWin = s.filter((r) => r.date <= '2026-12-31');
        out.push({
          account, character: last.character, platform: last.platform, handle: last.handle, url: last.url, date: last.date, collected_at: last.collected_at || '',
          views: Number(last.views), followers: Number(last.followers), posts: Number(last.posts),
          month_views: inWin.length ? Number(inWin[inWin.length - 1].views) : 0,
          views_change: prev ? Number(last.views) - Number(prev.views) : null,
          followers_change: prev ? Number(last.followers) - Number(prev.followers) : null,
        });
      }
      return out.sort((a, b) => b.month_views - a.month_views || b.views - a.views);
    },
  });

  dash.calc('kr_series', {
    inputs: ['accounts'],
    title: 'KR 날짜별 추이',
    description: '날짜마다 계정별 그날까지의 마지막 기록을 모아, 모든 계정 누적 조회수 합(KR1, 12/31까지)과 팔로워가 가장 많은 계정의 값(KR2).',
    fn: (accounts) => {
      const dates = Array.from(new Set(accounts.map((r) => r.date))).sort();
      const lastOf = new Map();
      const byDate = d3.group(accounts, (r) => r.date);
      return dates.map((date) => {
        for (const r of byDate.get(date) || []) lastOf.set(r.account, r);
        const rs = Array.from(lastOf.values());
        return {
          date,
          kr1: date <= '2026-12-31' ? d3.sum(rs, (r) => Number(r.views)) : null,
          kr2: d3.max(rs, (r) => Number(r.followers)),
          kr2_account: (rs.slice().sort((a, b) => Number(b.followers) - Number(a.followers))[0] || {}).account || '',
          accounts: rs.length,
        };
      });
    },
  });

  dash.calc('kr', {
    inputs: ['accounts_latest', 'kr_series'],
    title: 'KR 진행 상황',
    description: '모든 계정 누적 조회수 합(목표 10,000,000회)과 팔로워가 가장 많은 계정의 팔로워(목표 10,000명), 달성률, 전날 대비, 10/28부터 며칠째인지.',
    fn: (accounts_latest, kr_series) => {
      const top = (k) => accounts_latest.slice().sort((a, b) => b[k] - a[k])[0] || {};
      const f = top('followers'), l = top('views');
      const asOf = d3.max(accounts_latest, (r) => r.date) || '';
      const day = asOf >= '2026-10-28' ? Math.min(65, Math.round((Date.parse(asOf) - Date.parse('2026-10-28')) / 86400000) + 1) : 0;
      const elapsed = day / 65;
      const s = kr_series.slice().sort((a, b) => a.date.localeCompare(b.date));
      const last = s[s.length - 1] || {}, prev = s[s.length - 2] || null;
      const inWin = s.filter((r) => r.kr1 != null);
      const kr1 = inWin.length ? inWin[inWin.length - 1].kr1 : 0, kr2 = f.followers || 0;
      const state = (share) => day === 0 ? 'before' : share >= elapsed ? 'ahead' : 'behind';
      return [{
        as_of: asOf, as_of_time: d3.max(accounts_latest, (r) => r.collected_at) || asOf, day, elapsed,
        kr1_account: '계정 ' + accounts_latest.length + '개 합', kr1_value: kr1, kr1_share: kr1 / 10000000, kr1_state: state(kr1 / 10000000),
        kr1_delta: prev && prev.kr1 != null && last.kr1 != null ? last.kr1 - prev.kr1 : null,
        kr2_account: f.account || '', kr2_value: kr2, kr2_share: kr2 / 10000, kr2_state: state(kr2 / 10000),
        kr2_delta: prev ? last.kr2 - prev.kr2 : null, kr2_start: s.length ? s[0].kr2 : 0,
        lead_account: l.account || '', lead_views: l.views || 0,
      }];
    },
  });

  dash.calc('characters', {
    inputs: ['accounts_latest'],
    title: '캐릭터별 합계',
    description: '캐릭터마다 모든 플랫폼의 최신 팔로워와 누적 조회수를 더한 값.',
    fn: (accounts_latest) => Array.from(d3.rollup(accounts_latest, (rs) => ({
      followers: d3.sum(rs, (r) => r.followers), views: d3.sum(rs, (r) => r.views),
    }), (r) => r.character), ([character, o]) => ({character, ...o})),
  });

  dash.calc('videos_latest', {
    inputs: ['videos', 'accounts'],
    title: '영상별 최신 기록',
    description: '영상마다 가장 최근 기록의 조회수·좋아요·댓글·저장·공유, 올린 시각과 올린 지 며칠째인지.',
    fn: (videos, accounts) => { const LASTREAD = d3.rollup([...videos, ...(accounts || [])], (rs) => d3.max(rs, (r) => r.date), (r) => r.character + '|' + r.platform);
      return Array.from(d3.group(videos, (r) => r.video_key), ([video_key, rows]) => {
      const last = rows.slice().sort((a, b) => a.date.localeCompare(b.date)).pop();
      // 12/23 마블 「지금 이 계정에 떠있는 영상만」: 그 계정·플랫폼 마지막 수집에 안 보인 영상(삭제·비공개)은 gone
      const gone = last.date < LASTREAD.get(last.character + '|' + last.platform);
      return {video_key, title: last.title, character: last.character, platform: last.platform, url: last.url, posted: last.posted,
        age_days: Math.round((Date.parse(last.date) - Date.parse(last.posted)) / 86400000),
        views: Number(last.views), likes: last.likes == null ? null : Number(last.likes),
        comments: last.comments == null ? null : Number(last.comments),
        saves: last.saves == null ? null : Number(last.saves), shares: last.shares == null ? null : Number(last.shares),
        posted_at: last.posted_at || last.posted, archived: !!last.archived, gone};
    }).filter((r) => !r.gone).sort((a, b) => (a.archived - b.archived) || b.views - a.views); },
  });


  // GROUPS:linkmap
  const LINKMAP = {"김춘자": {"인스타그램": "chunja_ins", "유튜브": "chunja_yt", "틱톡": "chunja_tt", "채널 구분 전": "chunja"}, "김태식": {"인스타그램": "taesik_ins", "유튜브": "taesik_yt", "틱톡": "taesik_tt", "채널 구분 전": "taesik"}, "건강봇 한국": {"인스타그램": "ahealth_bot_ins", "유튜브": "ahealth_bot_yt"}, "건강봇 일본": {"인스타그램": "ahealth_bot_jp_ins", "유튜브": "ahealth_bot_jp_yt"}, "건강봇 대만": {"인스타그램": "ahealth_bot_tw_ins", "유튜브": "ahealth_bot_tw_yt"}, "뼈톡 한국": {"인스타그램": "bonetalk_ins", "유튜브": "bonetalk_yt", "틱톡": "bonetalk_tt"}, "뼈톡 일본": {"인스타그램": "bonetalk_jp_ins", "유튜브": "bonetalk_jp_yt"}, "뼈톡 대만": {"인스타그램": "bonetalk_tw_ins", "유튜브": "bonetalk_tw_yt"}, "뇌해설 한국": {"인스타그램": "pretty_health_ins", "유튜브": "pretty_health_yt"}, "뇌해설 일본": {"인스타그램": "pretty_health_jp_ins", "유튜브": "pretty_health_jp_yt"}, "뇌해설 대만": {"인스타그램": "pretty_health_tw_ins", "유튜브": "pretty_health_tw_yt"}, "미자 할매 한국": {"유튜브": "fit_mija82_kr_yt", "인스타그램": "fit_mija82_kr_ins"}, "미자 할매 일본": {"유튜브": "fit_mija82_jp_yt"}, "미자 할매 대만": {"유튜브": "fit_mija82_tw_yt"}, "1분 몸 공부 한국": {"유튜브": "ilbun_mom_yt"}, "1분 몸 공부 일본": {"유튜브": "ippun_karada_yt"}, "1분 몸 공부 대만": {"유튜브": "yifen_body_yt"}, "건강 한입 한국": {"유튜브": "haru_hanip_yt"}, "건강 한입 일본": {"유튜브": "karada_memo_yt"}, "건강 한입 대만": {"유튜브": "health_bite_daily_yt"}, "가볍게 하루 한국": {"유튜브": "oneuldo_gabyeopge_yt"}, "가볍게 하루 일본": {"유튜브": "yurukenko_biyori_yt"}, "가볍게 하루 대만": {"유튜브": "xiao_richang_yt"}, "한 달 해 봤더니 한국": {"유튜브": "handal_haebwatni_yt"}, "한 달 해 봤더니 일본": {"유튜브": "ikkagetsu_yattemita_yt"}, "한 달 해 봤더니 대만": {"유튜브": "tiaozhan_yigeyue_yt"}, "시니어 건강 순위 한국": {"유튜브": "?pid=Social_vari_senior_rank_kr&c=bio&af_channel=youtube"}, "시니어 건강 순위 일본": {"유튜브": "?pid=Social_vari_senior_rank_jp&c=bio&af_channel=youtube"}, "시니어 건강 순위 대만": {"유튜브": "?pid=Social_vari_senior_rank_tw&c=bio&af_channel=youtube"}, "옛 뇌해설 한국": {}, "옛 뇌해설 일본": {}, "옛 뇌해설 대만": {}, "옛 뼈톡 한국": {}, "옛 뼈톡 일본": {}, "옛 뼈톡 대만": {}, "옛 냉미남 한국": {}, "옛 냉미남 일본": {}, "옛 냉미남 대만": {}, "옛 베리 한국": {}, "옛 베리 일본": {}, "옛 베리 대만": {}, "건강봇": {"인스타그램": "ahealth_bot_ins", "유튜브": "ahealth_bot_yt"}, "의사샘 목·허리": {"인스타그램": "bonetalk_ins", "유튜브": "bonetalk_yt", "틱톡": "bonetalk_tt"}, "20대 홈트": {"인스타그램": "pretty_health_ins", "유튜브": "pretty_health_yt"}, "미자 할매": {"유튜브": "fit_mija82_kr_yt", "인스타그램": "fit_mija82_kr_ins"}};
  // /GROUPS:linkmap
  dash.calc('link_totals', {
    inputs: ['links'],
    title: '링크별 누적 클릭·설치',
    description: '캐릭터 × 채널 링크마다 누적 클릭·설치와 가장 최근 날짜의 클릭.',
    fn: (links) => {
      const out = [];
      for (const ch of Object.keys(LINKMAP)) for (const channel of ['인스타그램', '유튜브', '틱톡', '채널 구분 전']) {
        const rs = links.filter((r) => r.character === ch && r.channel === channel);
        const slug = LINKMAP[ch][channel];
        if (!slug && !rs.length) continue;
        const lastDate = d3.max(rs, (r) => r.date) || null;
        out.push({character: ch, channel, link: slug ? 'ahealth.onelink.me/0mmS' + (slug[0] === '?' ? '' : '/') + slug : '',
          clicks: d3.sum(rs, (r) => Number(r.clicks)), installs: d3.sum(rs, (r) => Number(r.installs)),
          last_date: lastDate, last_clicks: lastDate ? d3.sum(rs.filter((r) => r.date === lastDate), (r) => Number(r.clicks)) : 0});
      }
      return out;
    },
  });

  // 화면에 보이는 계정 이름(데이터 키 → 지금 이름)
  // GROUPS:disp
  const DISP = {"뼈톡 한국": "의사샘 목·허리 한국", "뼈톡 일본": "의사샘 목·허리 일본", "뼈톡 대만": "의사샘 목·허리 대만", "냉미남 한국": "몸에 좋은 음식 노트 한국", "냉미남 일본": "몸에 좋은 음식 노트 일본", "냉미남 대만": "몸에 좋은 음식 노트 대만", "뇌해설 한국": "20대 홈트 한국", "뇌해설 일본": "20대 홈트 일본", "뇌해설 대만": "20대 홈트 대만", "미자 할매 한국": "미자 할매 한국", "미자 할매 일본": "미자 할매 일본", "미자 할매 대만": "미자 할매 대만", "몸 신호 한국": "매일 3분 홈트 한국", "몸 신호 일본": "매일 3분 홈트 일본", "몸 신호 대만": "매일 3분 홈트 대만", "잠 한국": "잠 잘 자는 집 한국", "잠 일본": "잠 잘 자는 집 일본", "잠 대만": "잠 잘 자는 집 대만", "1분 몸 공부 한국": "1분 호흡 한국", "1분 몸 공부 일본": "1분 호흡 일본", "1분 몸 공부 대만": "1분 호흡 대만", "건강 한입 한국": "다이어트 요리 한국", "건강 한입 일본": "다이어트 요리 일본", "건강 한입 대만": "다이어트 요리 대만", "가볍게 하루 한국": "30일 챌린지 한국", "가볍게 하루 일본": "30일 챌린지 일본", "가볍게 하루 대만": "30일 챌린지 대만", "장 노트 일본": "오늘의 다이어트 밥 일본", "장 노트 대만": "오늘의 다이어트 밥 대만", "매일 조금 건강 일본": "걷기 댄스 일본", "매일 조금 건강 대만": "걷기 댄스 대만", "한 달 해 봤더니 한국": "30일 챌린지 2 한국", "한 달 해 봤더니 일본": "30일 챌린지 2 일본", "한 달 해 봤더니 대만": "30일 챌린지 2 대만", "시니어 건강 순위 한국": "시니어 순위 한국", "시니어 건강 순위 일본": "시니어 순위 일본", "시니어 건강 순위 대만": "시니어 순위 대만", "옛 뇌해설 한국": "옛 뇌해설 한국", "옛 뇌해설 일본": "옛 뇌해설 일본", "옛 뇌해설 대만": "옛 뇌해설 대만", "옛 뼈톡 한국": "옛 뼈톡 한국", "옛 뼈톡 일본": "옛 뼈톡 일본", "옛 뼈톡 대만": "옛 뼈톡 대만", "옛 냉미남 한국": "옛 냉미남 한국", "옛 냉미남 일본": "옛 냉미남 일본", "옛 냉미남 대만": "옛 냉미남 대만", "옛 베리 한국": "옛 베리 한국", "옛 베리 일본": "옛 베리 일본", "옛 베리 대만": "옛 베리 대만"};
  // /GROUPS:disp
  const dispOf = (c) => DISP[c] || c;
  // GROUPS:groupof
  const GROUPOF = {"김춘자": "김춘자", "김태식": "김태식", "몽인턴": "몽인턴", "건강봇": "건강봇", "건강봇 한국": "건강봇", "건강봇 일본": "건강봇", "건강봇 대만": "건강봇", "의사샘 목·허리": "의사샘 목·허리", "뼈톡 한국": "의사샘 목·허리", "뼈톡 일본": "의사샘 목·허리", "뼈톡 대만": "의사샘 목·허리", "몸에 좋은 음식 노트": "몸에 좋은 음식 노트 (숨김)", "냉미남 한국": "몸에 좋은 음식 노트 (숨김)", "냉미남 일본": "몸에 좋은 음식 노트 (숨김)", "냉미남 대만": "몸에 좋은 음식 노트 (숨김)", "20대 홈트": "20대 홈트", "뇌해설 한국": "20대 홈트", "뇌해설 일본": "20대 홈트", "뇌해설 대만": "20대 홈트", "미자 할매": "미자 할매", "미자 할매 한국": "미자 할매", "미자 할매 일본": "미자 할매", "미자 할매 대만": "미자 할매", "매일 3분 홈트": "매일 3분 홈트 (숨김)", "몸 신호 한국": "매일 3분 홈트 (숨김)", "몸 신호 일본": "매일 3분 홈트 (숨김)", "몸 신호 대만": "매일 3분 홈트 (숨김)", "잠 잘 자는 집": "잠 잘 자는 집 (숨김)", "잠 한국": "잠 잘 자는 집 (숨김)", "잠 일본": "잠 잘 자는 집 (숨김)", "잠 대만": "잠 잘 자는 집 (숨김)", "1분 호흡": "1분 호흡", "1분 몸 공부 한국": "1분 호흡", "1분 몸 공부 일본": "1분 호흡", "1분 몸 공부 대만": "1분 호흡", "다이어트 요리": "다이어트 요리", "건강 한입 한국": "다이어트 요리", "건강 한입 일본": "다이어트 요리", "건강 한입 대만": "다이어트 요리", "30일 챌린지": "30일 챌린지", "가볍게 하루 한국": "30일 챌린지", "가볍게 하루 일본": "30일 챌린지", "가볍게 하루 대만": "30일 챌린지", "오늘의 다이어트 밥": "오늘의 다이어트 밥 (숨김)", "장 노트 일본": "오늘의 다이어트 밥 (숨김)", "장 노트 대만": "오늘의 다이어트 밥 (숨김)", "걷기 댄스": "걷기 댄스 (숨김)", "매일 조금 건강 일본": "걷기 댄스 (숨김)", "매일 조금 건강 대만": "걷기 댄스 (숨김)", "30일 챌린지 2": "30일 챌린지 2", "한 달 해 봤더니 한국": "30일 챌린지 2", "한 달 해 봤더니 일본": "30일 챌린지 2", "한 달 해 봤더니 대만": "30일 챌린지 2", "시니어 순위": "시니어 순위", "시니어 건강 순위 한국": "시니어 순위", "시니어 건강 순위 일본": "시니어 순위", "시니어 건강 순위 대만": "시니어 순위", "옛 뇌해설": "옛 뇌해설", "옛 뇌해설 한국": "옛 뇌해설", "옛 뇌해설 일본": "옛 뇌해설", "옛 뇌해설 대만": "옛 뇌해설", "옛 뼈톡": "옛 뼈톡", "옛 뼈톡 한국": "옛 뼈톡", "옛 뼈톡 일본": "옛 뼈톡", "옛 뼈톡 대만": "옛 뼈톡", "옛 냉미남": "옛 냉미남", "옛 냉미남 한국": "옛 냉미남", "옛 냉미남 일본": "옛 냉미남", "옛 냉미남 대만": "옛 냉미남", "옛 베리": "옛 베리", "옛 베리 한국": "옛 베리", "옛 베리 일본": "옛 베리", "옛 베리 대만": "옛 베리"};
  // /GROUPS:groupof
  // 12/23 마블 「링크 유입으로 그래서 얼마나 설치했는데?」: 맨 위 요약(전체·최근 7일·계정별·날짜별)
  dash.calc('link_sum', {
    inputs: ['links'],
    title: '링크 유입 요약',
    description: '모든 소개 링크의 누른 수·설치 수를 전체, 최근 7일, 계정 묶음별, 날짜별로 더한 값.',
    fn: (links) => {
      const days = Array.from(new Set(links.map((r) => r.date))).sort();
      const end = days[days.length - 1] || '';
      const d7 = new Date(Date.parse(end) - 6 * 86400000).toISOString().slice(0, 10);
      const s = (rs, f) => d3.sum(rs, (r) => Number(r[f]) || 0);
      const recent = links.filter((r) => r.date >= d7);
      const by = Array.from(d3.group(links, (r) => GROUPOF[r.character] || r.character), ([name, rs]) => {
        const rr = rs.filter((r) => r.date >= d7);
        const inst = rs.filter((r) => Number(r.installs) > 0);
        return {name, clicks: s(rs, 'clicks'), installs: s(rs, 'installs'), c7: s(rr, 'clicks'), i7: s(rr, 'installs'),
          last_install: d3.max(inst, (r) => r.date) || null};
      }).sort((a, b) => b.installs - a.installs || b.clicks - a.clicks);
      const daily = days.slice(-14).map((d) => ({date: d, clicks: s(links.filter((r) => r.date === d), 'clicks'), installs: s(links.filter((r) => r.date === d), 'installs')}));
      return [{start: days[0] || '', end, d7, clicks: s(links, 'clicks'), installs: s(links, 'installs'), c7: s(recent, 'clicks'), i7: s(recent, 'installs'), by, daily}];
    },
  });
  // 12/28 마블 「한번에 안 들어오거든, 깔끔하게」: 계정 하나 = 한 줄, 누르면 나라·채널별이 펼쳐짐. 쉬는 계정은 맨 아래 한 줄로 접음.
  const lkOpen = new Set();
  dash.draw('linksum', (el) => {
    const sums = rowsOf('link_sum'), links = rowsOf('links'), pv = rowsOf('visit_latest');
    if (!sums || !sums.length || !links) { el.replaceChildren(); return; }
    const o = sums[0];
    const md = (d) => d ? Number(d.slice(5, 7)) + '/' + Number(d.slice(8, 10)) : '—';
    const n0 = (v) => v ? num(v) : '<span class="om-zero">0</span>';
    const grp = (c) => GROUPOF[c] || c;
    const cty = (c) => (/ (한국|일본|대만)$/.exec(c) || [])[1] || '';
    const rest = (name) => name.endsWith('(숨김)') || name === '김태식' || name === '몽인턴';
    const visits = (name) => (pv || []).filter((r) => grp(r.character) === name && r.total != null);
    const names = Array.from(new Set([...o.by.map((r) => r.name), ...Object.values(GROUPOF).filter((n) => !n.startsWith('옛 '))]));
    const acc = names.map((name) => {
      const r = o.by.find((x) => x.name === name) || {name, clicks: 0, installs: 0, c7: 0, i7: 0, last_install: null};
      const vs = visits(name);
      return {...r, visits: vs.length ? d3.sum(vs, (x) => x.total) : null};
    }).sort((x, y) => y.installs - x.installs || y.clicks - x.clicks);
    const live = acc.filter((r) => !rest(r.name)), idle = acc.filter((r) => rest(r.name));
    const tile = (lab, big, unit, sub) => `<div class="om-lk"><div class="om-lk-name">${lab}</div><div class="om-lk-big">${big}<small>${unit}</small></div><div class="om-acct-meta">${sub}</div></div>`;
    const span = `${md(o.start)}~${md(o.end)}`, span7 = `${md(o.d7)}~${md(o.end)}`;
    const tiles = `<div class="om-lk-grid om-lt-tiles">${tile('전체 설치', num(o.installs), '건', span)}${tile('최근 7일 설치', num(o.i7), '건', span7)}${tile('전체 링크 클릭', num(o.clicks), '회', span)}${tile('최근 7일 클릭', num(o.c7), '회', span7)}</div>`;
    const CH = ['인스타그램', '유튜브', '틱톡', '채널 구분 전'];
    // 12/28 마블: 한·일·대가 이름표를 같이 쓰던 계정은 나라 표로. 캠페인 bio(지난 링크)=누른 사람 위치, bio_kr·jp·tw(12/28부터)=계정별.
    const geoDetail = (name, gs, members) => {
      const G = {'한국': 'KR', '일본': 'JP', '대만': 'TW'}, C = {'한국': 'bio_kr', '일본': 'bio_jp', '대만': 'bio_tw'};
      const old = gs.filter((r) => !Object.values(C).includes(r.campaign)), neu = gs.filter((r) => Object.values(C).includes(r.campaign));
      const td = (rs, f) => `<td class="num">${n0(d3.sum(rs, (r) => Number(r[f])))}</td>`;
      const rows = Object.keys(G).map((k) => {
        const c = members.find((m) => cty(m) === k);
        const vs = (pv || []).filter((r) => r.character === c && r.total != null);
        const lk = Object.entries(LINKMAP[c] || {}).filter(([ch, slug]) => slug && CH.includes(ch)).map(([ch, slug]) => `<a href="https://ahealth.onelink.me/0mmS${slug[0] === '?' ? '' : '/'}${slug}" target="_blank" rel="noopener">${ch === '인스타그램' ? '인스타' : ch} ↗</a>`).join(' ');
        const o1 = old.filter((r) => r.geo === G[k]), n1 = neu.filter((r) => r.campaign === C[k]);
        return `<tr><td>${k}</td><td class="num">${vs.length ? num(d3.sum(vs, (x) => x.total)) : '기록 없음'}</td>${td(o1, 'clicks')}${td(o1, 'installs')}${td(n1, 'clicks')}${td(n1, 'installs')}<td class="om-lt-lk">${lk}</td></tr>`;
      });
      const etc = old.filter((r) => !Object.values(G).includes(r.geo));
      if (etc.length) rows.push(`<tr><td>그 외 나라</td><td></td>${td(etc, 'clicks')}${td(etc, 'installs')}<td></td><td></td><td></td></tr>`);
      const us = d3.sum(etc.filter((r) => r.geo === 'US'), (r) => Number(r.clicks));
      return `<table class="om-table om-lt-in"><thead><tr><th rowspan="2">나라</th><th rowspan="2" class="num">인스타·틱톡<br>프로필 방문</th><th colspan="2" class="num">지난 링크<br>(누른 사람 위치)</th><th colspan="2" class="num">12/28부터 새 링크<br>(계정별)</th><th rowspan="2">링크</th></tr><tr><th class="num">클릭</th><th class="num">설치</th><th class="num">클릭</th><th class="num">설치</th></tr></thead><tbody>${rows.join('')}</tbody></table>`
        + `<p class="om-note">12/28 전에는 세 나라 링크가 한 이름표를 써서, 어느 계정에서 눌렀는지는 모르고 누른 사람의 위치만 알 수 있어요.${us ? ` 그 외 나라 중 미국 ${num(us)}번은 사람이 아니라 자동 확인 클릭으로 추정해요.` : ''}</p>`;
    };
    const detail = (name) => {
      const ls = links.filter((r) => grp(r.character) === name);
      const members = Array.from(new Set([...Object.keys(LINKMAP), ...ls.map((r) => r.character)])).filter((c) => grp(c) === name);
      const gs = (rowsOf('link_geo') || []).filter((r) => r.character === name);
      if (gs.length) return geoDetail(name, gs, members);
      const order = {'': 0, '한국': 1, '일본': 2, '대만': 3};
      const shared = members.includes(name) && members.some((c) => cty(c));
      const rows = [];
      for (const c of members.sort((x, y) => order[cty(x)] - order[cty(y)])) for (const ch of CH) {
        const rs = ls.filter((r) => r.character === c && r.channel === ch);
        const v = (pv || []).find((r) => r.character === c && r.platform === ch && r.total != null);
        const isSum = shared && c === name;
        const slug = isSum ? null : (LINKMAP[c] || {})[ch];
        if (!rs.length && !v && !slug) continue;
        const noSplit = shared && !isSum;
        if (noSplit && !v) continue; // 클릭·설치도 방문도 없는 줄은 빼서 짧게
        const url = slug ? 'https://ahealth.onelink.me/0mmS' + (slug[0] === '?' ? '' : '/') + slug : '';
        rows.push(`<tr><td>${isSum ? '한·일·대 합계' : cty(c) || '전체'}</td><td>${ch === '채널 구분 전' ? '옛 공용 링크' : ch}</td>`
          + `<td class="num">${v && !isSum ? num(v.total) : '—'}</td>`
          + `<td class="num">${noSplit ? '—' : n0(d3.sum(rs, (r) => Number(r.clicks)))}</td><td class="num">${noSplit ? '—' : n0(d3.sum(rs, (r) => Number(r.installs)))}</td>`
          + `<td>${url ? `<a href="${url}" target="_blank" rel="noopener">열기 ↗</a>` : ''}</td></tr>`);
      }
      const why = shared ? '<p class="om-note">세 나라가 링크 집계를 같이 써서 클릭·설치는 합계로만 나와요.</p>' : '';
      return `<table class="om-table om-lt-in"><thead><tr><th>나라</th><th>채널</th><th class="num">프로필 방문</th><th class="num">클릭</th><th class="num">설치</th><th>링크</th></tr></thead><tbody>${rows.join('')}</tbody></table>${why}`;
    };
    const line = (r) => {
      const on = lkOpen.has(r.name), nm = r.name.replace(' (숨김)', '');
      return `<tr class="om-lt-row"><td><button type="button" class="om-lt-btn" data-acc="${r.name}" aria-expanded="${on}"><i></i>${nm}</button></td>`
        + `<td class="num om-lt-key">${n0(r.installs)}</td><td class="num">${n0(r.i7)}</td><td class="num">${n0(r.clicks)}</td><td class="num">${n0(r.c7)}</td>`
        + `<td class="num">${r.visits == null ? '—' : n0(r.visits)}</td><td class="num">${md(r.last_install)}</td></tr>`
        + (on ? `<tr class="om-lt-det"><td colspan="7">${detail(r.name)}</td></tr>` : '');
    };
    const idleOn = lkOpen.has('__idle');
    const add = (f) => d3.sum(idle, (r) => r[f] || 0);
    const idleLine = idle.length ? `<tr class="om-lt-row om-lt-idle"><td><button type="button" class="om-lt-btn" data-acc="__idle" aria-expanded="${idleOn}"><i></i>쉬는 계정 ${idle.length}개</button></td>`
      + `<td class="num om-lt-key">${n0(add('installs'))}</td><td class="num">${n0(add('i7'))}</td><td class="num">${n0(add('clicks'))}</td><td class="num">${n0(add('c7'))}</td><td class="num">${n0(add('visits'))}</td><td class="num">—</td></tr>` + (idleOn ? idle.map(line).join('') : '') : '';
    const table = `<section class="om-card"><div class="om-card-head"><h2 class="om-card-title">계정별 링크 유입</h2></div><p class="om-note">설치 많은 순이에요. 계정 이름을 누르면 나라·채널별로 펼쳐져요.</p>`
      + `<div class="om-scroll"><table class="om-table om-lt"><thead><tr><th>계정</th><th class="num">설치</th><th class="num">최근 7일 설치</th><th class="num">클릭</th><th class="num">최근 7일 클릭</th><th class="num">프로필 방문</th><th class="num">마지막 설치</th></tr></thead><tbody>${live.map(line).join('')}${idleLine}</tbody></table></div></section>`;
    const mx = d3.max(o.daily, (r) => r.installs) || 1;
    const bars = o.daily.map((r) => `<div class="om-ld"><b>${r.installs ? num(r.installs) : ''}</b><div class="om-ld-bar"><i style="height:${Math.round(r.installs / mx * 100)}%"></i></div><span>${md(r.date)}</span></div>`).join('');
    const daily = `<section class="om-card"><div class="om-card-head"><h2 class="om-card-title">날짜별 설치 (최근 14일)</h2></div><div class="om-ld-row">${bars}</div></section>`;
    el.innerHTML = `<div class="om-lt-wrap">${tiles}${table}${daily}</div>`;
    el.querySelectorAll('.om-lt-btn').forEach((x) => x.addEventListener('click', () => {
      const k = x.dataset.acc;
      if (lkOpen.has(k)) lkOpen.delete(k); else lkOpen.add(k);
      dash.draw('linksum');
      const again = Array.from(el.querySelectorAll('.om-lt-btn')).find((y) => y.dataset.acc === k);
      if (again) again.focus({preventScroll: true});
    }));
  });

  dash.calc('link_char', {
    inputs: ['links'],
    title: '캐릭터별 링크 합계',
    description: '캐릭터마다 모든 소개 링크의 누적 클릭·설치.',
    fn: (links) => Object.keys(LINKMAP).map((character) => ({character,
      clicks: d3.sum(links.filter((r) => r.character === character), (r) => Number(r.clicks)),
      installs: d3.sum(links.filter((r) => r.character === character), (r) => Number(r.installs))})),
  });


  dash.calc('visit_latest', {
    inputs: ['profile_visits'],
    title: '플랫폼별 프로필 방문',
    description: '캐릭터 × 플랫폼마다 가장 최근 누적 프로필 방문, 마지막 하루 방문(틱톡), 외부 링크 누름(인스타).',
    fn: (pv) => {
      const out = [];
      for (const ch of Object.keys(LINKMAP)) for (const platform of ['인스타그램', '틱톡', '유튜브']) {
        if (!LINKMAP[ch][platform] && !pv.some((r) => r.character === ch && r.platform === platform)) continue;
        const rs = pv.filter((r) => r.character === ch && r.platform === platform).sort((a, b) => a.date.localeCompare(b.date));
        const last = rs[rs.length - 1];
        const lastDaily = rs.filter((r) => r.daily != null).pop();
        out.push({character: ch, platform, has: !!last, total: last ? Number(last.total) : null, date: last ? last.date : null,
          daily: lastDaily ? Number(lastDaily.daily) : null, daily_date: lastDaily ? lastDaily.date : null,
          link_taps: last && last.link_taps != null ? Number(last.link_taps) : null});
      }
      return out;
    },
  });

  // GROUPS:chars
  const CHARS = ["김춘자", "몽인턴", "김태식", "건강봇 한국", "건강봇 일본", "건강봇 대만", "뼈톡 한국", "뼈톡 일본", "뼈톡 대만", "뇌해설 한국", "뇌해설 일본", "뇌해설 대만", "미자 할매 한국", "미자 할매 일본", "미자 할매 대만", "1분 몸 공부 한국", "1분 몸 공부 일본", "1분 몸 공부 대만", "건강 한입 한국", "건강 한입 일본", "건강 한입 대만", "가볍게 하루 한국", "가볍게 하루 일본", "가볍게 하루 대만", "한 달 해 봤더니 한국", "한 달 해 봤더니 일본", "한 달 해 봤더니 대만", "시니어 건강 순위 한국", "시니어 건강 순위 일본", "시니어 건강 순위 대만", "옛 뇌해설 한국", "옛 뇌해설 일본", "옛 뇌해설 대만", "옛 뼈톡 한국", "옛 뼈톡 일본", "옛 뼈톡 대만", "옛 냉미남 한국", "옛 냉미남 일본", "옛 냉미남 대만", "옛 베리 한국", "옛 베리 일본", "옛 베리 대만"];
  const GROUP_COLOR = {"뼈톡 한국": "#FF9500", "뼈톡 일본": "#E0A800", "뼈톡 대만": "#FF6B3D", "뇌해설 한국": "#AF52DE", "뇌해설 일본": "#8E44AD", "뇌해설 대만": "#C77DFF", "미자 할매 한국": "#FF2D55", "미자 할매 일본": "#D63384", "미자 할매 대만": "#FF6482", "1분 몸 공부 한국": "#5856D6", "1분 몸 공부 일본": "#7D7AFF", "1분 몸 공부 대만": "#FF9F0A", "건강 한입 한국": "#FFCC00", "건강 한입 일본": "#A2845E", "건강 한입 대만": "#AC8E68", "가볍게 하루 한국": "#8E8E93", "가볍게 하루 일본": "#636366", "가볍게 하루 대만": "#FF3B30", "한 달 해 봤더니 한국": "#30B0C7", "한 달 해 봤더니 일본": "#64D2FF", "한 달 해 봤더니 대만": "#0A84FF", "시니어 건강 순위 한국": "#AF52DE", "시니어 건강 순위 일본": "#BF5AF2", "시니어 건강 순위 대만": "#8944AB", "옛 뇌해설 한국": "#AF52DE", "옛 뇌해설 일본": "#8E44AD", "옛 뇌해설 대만": "#C77DFF", "옛 뼈톡 한국": "#FF9500", "옛 뼈톡 일본": "#E0A800", "옛 뼈톡 대만": "#FF6B3D", "옛 냉미남 한국": "#30B0C7", "옛 냉미남 일본": "#3A7BD5", "옛 냉미남 대만": "#5AC8FA", "옛 베리 한국": "#8E8E93", "옛 베리 일본": "#636366", "옛 베리 대만": "#AEAEB2"};
  // /GROUPS:chars
  const PLAT = {'인스타그램': 'IG', '유튜브': 'YT', '틱톡': 'TT'};
  const num = d3.format(',');
  const compact = (x) => x >= 10000 ? Intl.NumberFormat('ko', {notation: 'compact', maximumFractionDigits: 1}).format(x) : num(x);
  const fmts = {n: num, pct: (x) => (x > 0 && x < 0.01 ? d3.format('.2%') : d3.format('.1%'))(x), pct0: d3.format('.0%'), t: (x) => String(x)};
  const rowsOf = (id) => { const g = dash.data(id); return g.status === 'ok' && Array.isArray(g.data) ? g.data : null; };
  const YONA = {blue: '#0096FA', pink: '#FF2D55', green: '#34C759', purple: '#CB30E0'};
  const CHAR_COLOR = {'김춘자': YONA.pink, '몽인턴': YONA.green, '김태식': YONA.purple, '건강봇 한국': YONA.blue, '건강봇 일본': '#5856D6', '건강봇 대만': '#00A3A3', ...GROUP_COLOR};
  const colorOf = (character) => CHAR_COLOR[character] || YONA.blue;
  const when = (iso) => iso ? iso.slice(5, 10).replace('-', '/') + (iso.length > 10 ? ' ' + iso.slice(11, 16) : '') : '—';
  const signed = (x) => x == null ? '—' : (x > 0 ? '▲ +' : x < 0 ? '▼ ' : '') + num(x);

  const paint = () => {
    document.querySelectorAll('#dash-root [data-ci]').forEach((el) => el.style.setProperty('--om-c', colorOf(CHARS[Number(el.dataset.ci)])));
    document.querySelectorAll('#dash-root .om-kr[data-kr]').forEach((el) => el.style.setProperty('--om-c', YONA.blue));
  };
  paint();
  dash.onData(paint);

  const pick = (el) => {
    const rows = rowsOf(el.dataset.source);
    if (!rows) return null;
    let r;
    if (el.dataset.where) {
      const i = el.dataset.where.indexOf('=');
      const k = el.dataset.where.slice(0, i), val = decodeURIComponent(el.dataset.where.slice(i + 1));
      r = rows.find((x) => String(x[k]) === val);
    } else r = rows[Number(el.dataset.row || 0)];
    return r ? r[el.dataset.field] : null;
  };

  dash.draw('v', (el) => {
    const v = pick(el);
    el.textContent = v == null || v === '' ? '—' : fmts[el.dataset.fmt || 'n'](v);
  });

  dash.draw('delta', (el) => {
    const v = pick(el);
    el.textContent = signed(v);
    el.style.color = v > 0 ? 'var(--color-ok)' : v < 0 ? 'var(--color-bad)' : 'var(--color-fg-muted)';
  });

  dash.draw('bar', (el) => {
    const v = Number(pick(el));
    if (pick(el) == null || Number.isNaN(v)) { el.textContent = '—'; return; }
    const fill = document.createElement('div');
    fill.className = 'om-fill';
    fill.style.width = Math.min(100, v * 100) + '%';
    el.replaceChildren(fill);
  });

  dash.draw('clock', (el) => {
    const v = pick(el);
    if (v == null) { el.textContent = '—'; return; }
    const fill = document.createElement('div');
    fill.className = 'om-clock-fill';
    fill.style.width = Math.min(100, (Number(v) / 65) * 100) + '%';
    el.replaceChildren(fill);
  });

  dash.draw('status', (el) => {
    const st = pick(el) || 'before';
    el.textContent = '';
    el.parentElement.querySelectorAll('.om-pill[data-state]').forEach((p) => { p.hidden = p.dataset.state !== st; });
  });

  const sparkline = (pts, color, w, h) => {
    const svg = d3.create('svg').attr('width', w).attr('height', h).attr('viewBox', `0 0 ${w} ${h}`);
    if (!pts.length) return svg.node();
    const x = pts.length > 1 ? d3.scaleLinear([0, pts.length - 1], [3, w - 4]) : () => w - 4;
    const y = d3.scaleLinear([0, d3.max(pts) || 1], [h - 3, 3]);
    if (pts.length > 1) {
      svg.append('path').attr('d', d3.line().x((_, i) => x(i)).y((p) => y(p))(pts))
        .attr('fill', 'none').attr('stroke', color).attr('stroke-width', 2).attr('stroke-linecap', 'round').attr('stroke-linejoin', 'round');
    } else {
      svg.append('line').attr('x1', 3).attr('x2', w - 4).attr('y1', y(pts[0])).attr('y2', y(pts[0]))
        .attr('stroke', 'var(--cds-chart-grid)').attr('stroke-width', 2).attr('stroke-dasharray', '3 3');
    }
    svg.append('circle').attr('cx', x(pts.length - 1)).attr('cy', y(pts[pts.length - 1])).attr('r', 3.5).attr('fill', color);
    return svg.node();
  };

  dash.draw('accts', (el) => {
    const latest = rowsOf('accounts_latest');
    const hist = rowsOf('accounts') || [];
    if (!latest) { el.replaceChildren(); return; }
    const ch = el.dataset.character;
    const color = colorOf(ch);
    const order = ['유튜브', '인스타그램', '틱톡'];
    const mine = latest.filter((r) => r.character === ch).sort((a, b) => b.views - a.views || order.indexOf(a.platform) - order.indexOf(b.platform));
    el.replaceChildren(...mine.map((r) => {
      const card = document.createElement('div');
      card.className = 'om-acct';
      const top = document.createElement('div');
      top.className = 'om-acct-top';
      const chip = document.createElement('span');
      chip.className = 'om-chip';
      chip.textContent = PLAT[r.platform] || r.platform;
      const name = document.createElement('span');
      name.textContent = r.platform;
      const link = document.createElement('a');
      link.href = r.url; link.target = '_blank'; link.rel = 'noopener';
      link.textContent = '@' + r.handle;
      top.append(chip, name, link);
      const left = document.createElement('div');
      const big = document.createElement('div');
      big.className = 'om-acct-num';
      big.textContent = compact(r.views);
      const unit = document.createElement('small');
      unit.textContent = '회 조회';
      big.append(unit);
      const meta = document.createElement('div');
      meta.className = 'om-acct-meta';
      const fb = document.createElement('b'); fb.textContent = num(r.followers);
      const pb = document.createElement('b'); pb.textContent = num(r.posts);
      meta.append('팔로워 ', fb, ' · 영상 ', pb);
      if (r.views_change != null) {
        const d = document.createElement('span');
        d.textContent = ' · 전날 ' + signed(r.views_change);
        d.style.color = r.views_change > 0 ? 'var(--color-ok)' : 'var(--color-fg-muted)';
        meta.append(d);
      }
      left.append(big, meta);
      const pts = hist.filter((h) => h.account === r.account).sort((a, b) => a.date.localeCompare(b.date)).map((h) => Number(h.views));
      card.append(top, left, sparkline(pts, color, 96, 36));
      return card;
    }));
    if (!mine.length) {
      const empty = document.createElement('div');
      empty.className = 'om-empty';
      empty.textContent = '기록된 계정이 없어요';
      el.append(empty);
    }
  });

  dash.draw('krchart', (el) => {
    const rows = rowsOf('kr_series');
    el.replaceChildren();
    if (!rows) return;
    const k = el.dataset.kr;
    const key = 'kr' + k;
    const target = k === '1' ? 10000000 : 10000;
    const start = new Date(k === '1' ? '2026-10-28T00:00:00' : '2026-10-29T00:00:00');
    const nov1 = new Date('2026-12-01T00:00:00');
    const end = new Date('2026-12-31T00:00:00');
    const color = YONA.blue;
    const pts = rows.filter((r) => r[key] != null).map((r) => ({d: new Date(r.date + 'T00:00:00'), v: Number(r[key]), day: r.date}));
    const W = Math.max(280, el.clientWidth || 560), H = 230;
    const unit = k === '1' ? '회' : '명';
    const y = d3.scaleLinear([0, target * 1.12], [H - 22, 8]);
    const ticks = [0, target / 2, target];
    const svg = d3.select(el).append('svg').attr('width', '100%').attr('viewBox', `0 0 ${W} ${H}`);
    const probe = svg.append('text').attr('font-size', 11).text(compact(target));
    const left = Math.ceil(probe.node().getComputedTextLength() * 1.15) + 16;
    probe.remove();
    const tLabel = svg.append('text').attr('font-size', 11).text('목표 ' + compact(target));
    const right = Math.ceil(tLabel.node().getComputedTextLength() * 1.15) + 28;
    tLabel.remove();
    const x = d3.scaleTime([start, end], [left, W - right]);
    svg.append('rect').attr('x', x(nov1)).attr('y', 4).attr('width', x(end) - x(nov1)).attr('height', H - 26)
      .attr('fill', 'var(--cds-chart-grid)').attr('opacity', k === '2' ? .6 : 0);
    svg.append('g').selectAll('line').data(ticks).join('line')
      .attr('x1', left).attr('x2', W - right).attr('y1', y).attr('y2', y).attr('stroke', 'var(--cds-chart-grid)');
    svg.append('g').selectAll('text').data(ticks).join('text')
      .attr('x', left - 6).attr('y', (t) => y(t) + 4).attr('text-anchor', 'end').attr('font-size', 11)
      .attr('fill', 'var(--color-fg-muted)').text((t) => compact(t));
    svg.append('line').attr('x1', left).attr('x2', W - right).attr('y1', y(target)).attr('y2', y(target))
      .attr('stroke', 'var(--cds-chart-reference)').attr('stroke-width', 1.5);
    svg.append('text').attr('x', W - right + 6).attr('y', y(target) + 4).attr('font-size', 11)
      .attr('fill', 'var(--color-fg-muted)').text('목표 ' + compact(target));
    svg.append('line').attr('x1', x(start)).attr('y1', y(k === '1' ? 0 : (pts.length ? pts[0].v : 0)))
      .attr('x2', x(end)).attr('y2', y(target)).attr('stroke', 'var(--cds-chart-reference)').attr('stroke-dasharray', '4 4');
    const xt = [start, new Date('2026-12-01T00:00:00'), end];
    svg.append('g').selectAll('text').data(xt).join('text')
      .attr('x', x).attr('y', H - 5).attr('text-anchor', (d, i) => i === 0 ? 'start' : i === xt.length - 1 ? 'end' : 'middle')
      .attr('font-size', 11).attr('fill', 'var(--color-fg-muted)').text(d3.timeFormat('%-m/%-d'));
    if (pts.length) {
      if (pts.length > 1) {
        svg.append('path').attr('d', d3.line().x((p) => x(p.d)).y((p) => y(p.v))(pts)).attr('fill', 'none')
          .attr('stroke', color).attr('stroke-width', 2).attr('stroke-linecap', 'round').attr('stroke-linejoin', 'round');
      }
      const lastP = pts[pts.length - 1];
      svg.append('circle').attr('cx', x(lastP.d)).attr('cy', y(lastP.v)).attr('r', 4.5).attr('fill', color);
      svg.append('text').attr('x', x(lastP.d) + 8).attr('y', y(lastP.v) - 8).attr('font-size', 12).attr('font-weight', 700)
        .attr('fill', 'var(--color-fg)').text(num(lastP.v));
    }
    const tip = document.createElement('div');
    tip.className = 'om-tip';
    tip.hidden = true;
    el.append(tip);
    svg.on('mousemove', (event) => {
      if (!pts.length) return;
      const [mx] = d3.pointer(event);
      const t = x.invert(mx);
      const p = pts.reduce((a, b) => Math.abs(b.d - t) < Math.abs(a.d - t) ? b : a);
      const head = document.createElement('div'); head.className = 'd'; head.textContent = p.day;
      const val = document.createElement('div'); val.textContent = num(p.v) + unit;
      tip.replaceChildren(head, val);
      tip.hidden = false;
      const bw = el.clientWidth;
      tip.style.left = Math.max(0, Math.min(bw - tip.offsetWidth, (x(p.d) / W) * bw + 10)) + 'px';
      tip.style.top = '4px';
    });
    svg.on('mouseleave', () => { tip.hidden = true; });
  });

  dash.calc('bot_eps', {
    inputs: ['videos_latest'],
    title: '건강봇 편별 나라 비교',
    description: '건강봇 한국·일본·대만 계정의 같은 제목 영상을 묶어 나라별 조회수(인스타+유튜브)와 합계.',
    fn: (videos_latest) => Array.from(d3.group(videos_latest.filter((r) => r.character.startsWith('건강봇')), (r) => r.title), ([title, rs]) => {
      const by = (c) => { const x = rs.filter((r) => r.character === c); return x.length ? d3.sum(x, (r) => r.views) : null; };
      return {title, posted: d3.min(rs, (r) => r.posted), kr: by('건강봇 한국'), jp: by('건강봇 일본'), tw: by('건강봇 대만'), total: d3.sum(rs, (r) => r.views)};
    }).sort((a, b) => b.posted.localeCompare(a.posted) || b.total - a.total),
  });

  dash.draw('boteps', (el) => {
    const rows = rowsOf('bot_eps');
    if (!rows) { el.replaceChildren(); return; }
    el.replaceChildren(...rows.map((r) => {
      const tr = document.createElement('tr');
      const td = (t, cls) => { const c = document.createElement('td'); if (cls) c.className = cls; c.textContent = t; tr.append(c); return c; };
      td(r.title); td(when(r.posted));
      const best = d3.max([r.kr, r.jp, r.tw].map((v) => v || 0));
      for (const [k, ch] of [['kr', '건강봇 한국'], ['jp', '건강봇 일본'], ['tw', '건강봇 대만']]) {
        const c = td(r[k] == null ? '—' : num(r[k]), 'num');
        if (r[k] != null && r[k] === best && best > 0) { c.style.fontWeight = '800'; c.style.color = colorOf(ch); }
      }
      td(num(r.total), 'num').style.fontWeight = '700';
      return tr;
    }));
  });

  // 묶음(뼈톡·냉미남 등) 편별 나라 비교 — 건강봇 표와 같은 모양
  for (const [gk, gname] of [['bone', '뼈톡'], ['lover', '냉미남'], ['brain', '뇌해설'], ['mija', '미자 할매'], ['old_brain', '옛 뇌해설'], ['old_bone', '옛 뼈톡'], ['old_lover', '옛 냉미남'], ['old_beri', '옛 베리']]) {
    dash.calc('eps_' + gk, {
      inputs: ['videos_latest'],
      title: gname + ' 편별 나라 비교',
      description: gname + ' 한국·일본·대만 계정의 같은 제목 영상을 묶어 나라별 조회수(인스타+유튜브+틱톡)와 합계.',
      fn: (videos_latest) => Array.from(d3.group(videos_latest.filter((r) => r.character.startsWith(gname + ' ')), (r) => r.title), ([title, rs]) => {
        const by = (c) => { const x = rs.filter((r) => r.character === c); return x.length ? d3.sum(x, (r) => r.views) : null; };
        return {title, posted: d3.min(rs, (r) => r.posted) || '', kr: by(gname + ' 한국'), jp: by(gname + ' 일본'), tw: by(gname + ' 대만'), total: d3.sum(rs, (r) => r.views)};
      }).sort((a, b) => b.posted.localeCompare(a.posted) || b.total - a.total),
    });
    dash.draw('grpeps_' + gk, (el) => {
      const rows = rowsOf('eps_' + gk);
      if (!rows) { el.replaceChildren(); return; }
      el.replaceChildren(...rows.map((r) => {
        const tr = document.createElement('tr');
        const td = (t, cls) => { const c = document.createElement('td'); if (cls) c.className = cls; c.textContent = t; tr.append(c); return c; };
        td(r.title); td(when(r.posted));
        const best = d3.max([r.kr, r.jp, r.tw].map((v) => v || 0));
        for (const [k, ch] of [['kr', gname + ' 한국'], ['jp', gname + ' 일본'], ['tw', gname + ' 대만']]) {
          const c = td(r[k] == null ? '—' : num(r[k]), 'num');
          if (r[k] != null && r[k] === best && best > 0) { c.style.fontWeight = '800'; c.style.color = colorOf(ch); }
        }
        td(num(r.total), 'num').style.fontWeight = '700';
        return tr;
      }));
    });
  }

  dash.draw('vids', (el) => {
    const rows = rowsOf('videos_latest');
    if (!rows) { el.replaceChildren(); return; }
    const vmax = d3.max(rows.filter((r) => !r.archived), (r) => r.views) || 1;
    el.replaceChildren(...rows.map((r) => {
      const tr = document.createElement('tr');
      tr.dataset.key = r.video_key;
      if (r.archived) tr.className = 'om-archived';
      const td = (text, cls) => { const c = document.createElement('td'); if (cls) c.className = cls; if (text != null) c.textContent = text; tr.append(c); return c; };
      const t = td(null);
      const a = document.createElement('a'); a.href = r.url; a.target = '_blank'; a.rel = 'noopener'; a.textContent = r.title;
      t.append(a);
      if (r.archived) { const tag = document.createElement('span'); tag.className = 'om-paused'; tag.textContent = '보관됨'; t.append(' ', tag); }
      const c = td(null);
      const dot = document.createElement('span'); dot.className = 'om-dot'; dot.style.background = colorOf(r.character);
      c.append(dot, dispOf(r.character));
      td(r.platform);
      td(when(r.posted_at));
      for (const k of ['likes', 'comments', 'saves', 'shares']) td(r[k] == null ? '—' : num(r[k]), 'num');
      const v = td(null, 'num');
      const wrap = document.createElement('div'); wrap.className = 'om-viewbar';
      const bar = document.createElement('i'); bar.style.width = Math.max(2, (r.views / vmax) * 80) + 'px'; bar.style.background = colorOf(r.character);
      const n = document.createElement('span'); n.textContent = num(r.views);
      wrap.append(bar, n);
      v.append(wrap);
      return tr;
    }));
  });
  dash.calc('episodes', {
    inputs: ['videos_latest'],
    title: '게시물별 합계',
    description: '같은 캐릭터가 같은 제목으로 여러 플랫폼에 올린 영상을 한 게시물로 묶어 조회수·좋아요를 더한 값.',
    fn: (videos_latest) => Array.from(d3.group(videos_latest, (r) => r.character + '|' + r.title), ([ep_key, rs]) => ({
      ep_key, character: rs[0].character, title: rs[0].title, posted: d3.min(rs, (r) => r.posted), posted_at: d3.min(rs, (r) => r.posted_at),
      views: d3.sum(rs.filter((r) => !r.archived), (r) => r.views), likes: d3.sum(rs, (r) => r.likes || 0), platforms: rs.length,
    })).sort((a, b) => b.posted_at.localeCompare(a.posted_at) || b.views - a.views),
  });


  const CHAN_CHIP = {'인스타그램': 'IG', '유튜브': 'YT', '틱톡': 'TT', '채널 구분 전': '공용'};
  dash.draw('links', (el) => {
    const rows = rowsOf('link_totals');
    if (!rows) { el.replaceChildren(); return; }
    el.replaceChildren(...rows.filter((r) => r.character === el.dataset.character).map((r) => {
      const card = document.createElement('div');
      card.className = 'om-lk' + (r.channel === '채널 구분 전' ? ' old' : '');
      const nm = document.createElement('div'); nm.className = 'om-lk-name';
      const chip = document.createElement('span'); chip.className = 'om-chip'; chip.textContent = CHAN_CHIP[r.channel];
      nm.append(chip, r.channel);
      const url = document.createElement(r.link ? 'a' : 'div'); url.className = 'om-lk-url'; url.textContent = r.link || (r.clicks ? '주소 기록 없음' : '링크 없음');
      if (r.link) { url.href = 'https://' + r.link; url.target = '_blank'; url.rel = 'noopener'; }
      const big = document.createElement('div'); big.className = 'om-lk-big'; big.textContent = num(r.clicks);
      const u = document.createElement('small'); u.textContent = '클릭'; big.append(u);
      const meta = document.createElement('div'); meta.className = 'om-acct-meta';
      const ib = document.createElement('b'); ib.textContent = num(r.installs);
      meta.append('설치 ', ib);
      if (r.last_date) meta.append(' · ' + when(r.last_date) + ' ' + num(r.last_clicks) + '클릭');
      else meta.append(' · 아직 클릭 없음');
      card.append(nm, url, big, meta);
      return card;
    }));
  });


  dash.draw('visits', (el) => {
    const rows = rowsOf('visit_latest');
    if (!rows) { el.replaceChildren(); return; }
    el.replaceChildren(...rows.filter((r) => r.character === el.dataset.character).map((r) => {
      const card = document.createElement('div');
      card.className = 'om-lk' + (r.has ? '' : ' old');
      const nm = document.createElement('div'); nm.className = 'om-lk-name';
      const chip = document.createElement('span'); chip.className = 'om-chip'; chip.textContent = PLAT[r.platform];
      nm.append(chip, r.platform);
      card.append(nm);
      if (!r.has) {
        const m = document.createElement('div'); m.className = 'om-acct-meta';
        m.textContent = r.platform === '유튜브' ? '유튜브는 프로필 방문 수를 제공하지 않아요' : r.platform === '틱톡' ? '틱톡은 로그인된 계정만 읽혀요' : '아직 못 읽었어요';
        card.append(m); return card;
      }
      const big = document.createElement('div'); big.className = 'om-lk-big'; big.textContent = num(r.total);
      const u = document.createElement('small'); u.textContent = '회 방문 누적'; big.append(u);
      const meta = document.createElement('div'); meta.className = 'om-acct-meta';
      meta.append(when(r.date) + '까지');
      if (r.daily != null) { const b = document.createElement('b'); b.textContent = num(r.daily); meta.append(' · ' + when(r.daily_date) + ' 하루 ', b, '회'); }
      if (r.link_taps != null) { const b = document.createElement('b'); b.textContent = num(r.link_taps); meta.append(' · 링크 누름 ', b, '회'); }
      card.append(big, meta);
      return card;
    }));
  });

  dash.draw('linkrows', (el) => {
    const rows = rowsOf('links');
    if (!rows) { el.replaceChildren(); return; }
    el.replaceChildren(...rows.slice().sort((a, b) => b.date.localeCompare(a.date) || a.character.localeCompare(b.character) || a.channel.localeCompare(b.channel)).map((r) => {
      const tr = document.createElement('tr');
      const td = (t, cls) => { const c = document.createElement('td'); if (cls) c.className = cls; c.textContent = t; tr.append(c); return c; };
      td(when(r.date));
      const c = td('');
      const dot = document.createElement('span'); dot.className = 'om-dot'; dot.style.background = colorOf(r.character);
      c.append(dot, dispOf(r.character));
      const chn = td(r.channel);
      if (r.date <= '2026-11-12') { const tag = document.createElement('span'); tag.className = 'om-paused'; tag.textContent = '시험 포함'; chn.append(' ', tag); }
      td(num(r.clicks), 'num'); td(num(r.installs), 'num');
      return tr;
    }));
  });

  dash.draw('linkchart', (el) => {
    const rows = rowsOf('links');
    el.replaceChildren();
    if (!rows || !rows.length) return;
    const days = Array.from(new Set(rows.map((r) => r.date))).sort();
    const chars = Array.from(new Set(rows.map((r) => r.character))).filter((c) => LINKMAP[c]);
    const data = days.map((d) => ({d, ...Object.fromEntries(chars.map((c) => [c, d3.sum(rows.filter((r) => r.date === d && r.character === c), (r) => Number(r.clicks))]))}));
    const W = Math.max(280, el.clientWidth || 560), H = 200;
    const ymax = d3.max(data, (r) => d3.max(chars, (c) => r[c])) || 1;
    const y = d3.scaleLinear([0, ymax], [H - 24, 12]).nice();
    const yt = y.ticks(4);
    const svg = d3.select(el).append('svg').attr('width', '100%').attr('viewBox', `0 0 ${W} ${H}`);
    const left = 34;
    const x0 = d3.scaleBand(days, [left, W - 8]).padding(0.25);
    const x1 = d3.scaleBand(chars, [0, x0.bandwidth()]).padding(0.1);
    svg.append('g').selectAll('line').data(yt).join('line').attr('x1', left).attr('x2', W - 8).attr('y1', y).attr('y2', y).attr('stroke', 'var(--cds-chart-grid)');
    svg.append('g').selectAll('text').data(yt).join('text').attr('x', left - 6).attr('y', (t) => y(t) + 4).attr('text-anchor', 'end').attr('font-size', 11).attr('fill', 'var(--color-fg-muted)').text((t) => num(t));
    const g = svg.append('g').selectAll('g').data(data).join('g').attr('transform', (r) => `translate(${x0(r.d)},0)`);
    g.selectAll('rect').data((r) => chars.map((c) => ({c, v: r[c], d: r.d}))).join('rect')
      .attr('x', (p) => x1(p.c)).attr('width', x1.bandwidth()).attr('y', (p) => y(p.v)).attr('height', (p) => Math.max(0, y(0) - y(p.v)))
      .attr('rx', 3).attr('fill', (p) => colorOf(p.c)).append('title').text((p) => `${p.d} ${dispOf(p.c)} ${num(p.v)}클릭`);
    svg.append('g').selectAll('text').data(days).join('text').attr('x', (d) => x0(d) + x0.bandwidth() / 2).attr('y', H - 6).attr('text-anchor', 'middle')
      .attr('font-size', 11).attr('fill', 'var(--color-fg-muted)').text((d) => when(d));
  });

  // tabs
  const pages = () => document.querySelectorAll('#dash-root .om-page[data-page]');
  const show = (name) => {
    let found = false;
    pages().forEach((pg) => { pg.hidden = pg.dataset.page !== name; if (!pg.hidden) found = true; });
    if (!found) { pages().forEach((pg) => { pg.hidden = pg.dataset.page !== 'all'; }); name = 'all'; }
    document.querySelectorAll('#dash-root .om-tab').forEach((t) => t.setAttribute('aria-selected', String(t.dataset.tab === name)));
  };
  document.querySelectorAll('#dash-root .om-tab').forEach((t) => t.addEventListener('click', () => {
    show(t.dataset.tab);
    dash.setLink(t.dataset.tab === 'all' ? 'all' : 'p-' + t.dataset.tab);
  }));
  document.querySelectorAll('#dash-root .om-goto').forEach((b) => b.addEventListener('click', () => {
    show(b.dataset.goto);
    dash.setLink('p-' + b.dataset.goto);
    const top = document.getElementById('tabs');
    if (top) top.scrollIntoView();
  }));
  const hash = location.hash.slice(1);
  if (hash.startsWith('p-')) show(hash.slice(2));

  // episode selection per character
  const chosen = {};
  const PLAT_ORDER = ['유튜브', '인스타그램', '틱톡'];
  const PLAT_COLOR = {'유튜브': YONA.pink, '인스타그램': YONA.purple};
  const platColor = (p) => PLAT_COLOR[p] || 'var(--color-fg)';

  dash.draw('eplist', (el) => {
    const rows = rowsOf('episodes');
    if (!rows) { el.replaceChildren(); return; }
    const ch = el.dataset.character;
    const mine = rows.filter((r) => r.character === ch);
    if (!mine.length) {
      const e = document.createElement('div'); e.className = 'om-empty'; e.textContent = '아직 올린 게시물이 없어요';
      el.replaceChildren(e); return;
    }
    if (!chosen[ch] || !mine.some((r) => r.ep_key === chosen[ch])) chosen[ch] = mine[0].ep_key;
    el.replaceChildren(...mine.map((r) => {
      const b = document.createElement('button');
      b.className = 'om-ep';
      b.setAttribute('aria-pressed', String(r.ep_key === chosen[ch]));
      const t = document.createElement('span'); t.className = 'om-ep-title'; t.textContent = r.title;
      const m = document.createElement('span'); m.className = 'om-ep-meta';
      const v = document.createElement('b'); v.textContent = num(r.views);
      const d = document.createElement('span'); d.textContent = when(r.posted_at) + ' 올림';
      const pl = document.createElement('span'); pl.textContent = '플랫폼 ' + r.platforms + '곳';
      m.append(v, '회', d, pl);
      b.append(t, m);
      b.addEventListener('click', () => { chosen[ch] = r.ep_key; dash.draw('eplist'); dash.draw('epdetail'); });
      return b;
    }));
  });

  dash.draw('epdetail', (el) => {
    const latest = rowsOf('videos_latest');
    const hist = rowsOf('videos') || [];
    el.replaceChildren();
    if (!latest) return;
    const ch = el.dataset.character;
    const key = chosen[ch];
    const mine = latest.filter((r) => r.character === ch && key === r.character + '|' + r.title);
    if (!mine.length) return;
    const head = document.createElement('div'); head.className = 'om-ep-h';
    const h3 = document.createElement('h3'); h3.textContent = mine[0].title;
    const sub = document.createElement('span'); sub.textContent = '합계 ' + num(d3.sum(mine, (r) => r.views)) + '회 · ' + when(d3.min(mine, (r) => r.posted_at)) + ' 처음 올림';
    head.append(h3, sub);
    const plats = document.createElement('div'); plats.className = 'om-plats';
    for (const p of PLAT_ORDER) {
      const r = mine.find((x) => x.platform === p);
      const card = document.createElement('div');
      card.className = 'om-plat' + (r ? (r.archived ? ' om-archived' : '') : ' none');
      card.style.setProperty('--om-pc', platColor(p));
      if (!r) { card.textContent = p + '에는 올리지 않았어요'; plats.append(card); continue; }
      const nm = document.createElement('div'); nm.className = 'om-plat-name';
      const nt = document.createElement('span'); nt.textContent = r.archived ? p + ' · 보관됨' : p;
      const a = document.createElement('a'); a.href = r.url; a.target = '_blank'; a.rel = 'noopener'; a.textContent = '열기 ↗';
      nm.append(nt, a);
      const big = document.createElement('div'); big.className = 'om-plat-big'; big.textContent = num(r.views);
      const u = document.createElement('small'); u.textContent = '회 조회'; big.append(u);
      const st = document.createElement('div'); st.className = 'om-stats';
      const prevRow = hist.filter((h) => h.video_key === r.video_key).sort((x, y) => x.date.localeCompare(y.date)).slice(-2);
      const dv = prevRow.length === 2 ? Number(prevRow[1].views) - Number(prevRow[0].views) : null;
      for (const [label, val] of [['좋아요', r.likes], ['댓글', r.comments], ['저장', r.saves], ['공유', r.shares], ['전날 대비 조회', dv], ['올린 시각', r.posted_at]]) {
        const l = document.createElement('span'); l.textContent = label;
        const b = document.createElement('b');
        b.textContent = val == null ? '—' : label === '전날 대비 조회' ? signed(val) : label === '올린 시각' ? when(val) : num(val);
        st.append(l, b);
      }
      card.append(nm, big, st);
      plats.append(card);
    }
    const chartBox = document.createElement('div'); chartBox.className = 'om-epchart';
    el.append(head, plats, chartBox);
    const series = mine.map((r) => ({
      name: r.platform, color: platColor(r.platform),
      pts: hist.filter((h) => h.video_key === r.video_key).map((h) => ({d: new Date(h.date + 'T00:00:00'), v: Number(h.views), day: h.date})).sort((a, b) => a.d - b.d),
    }));
    const all = series.flatMap((s) => s.pts);
    const W = Math.max(280, chartBox.clientWidth || el.clientWidth || 560), H = 220;
    let [d0, d1] = d3.extent(all, (p) => p.d);
    const posted = new Date(d3.min(mine, (r) => r.posted) + 'T00:00:00');
    if (posted < d0) d0 = posted;
    const minEnd = d3.timeDay.offset(d0, 7);
    if (d1 < minEnd) d1 = minEnd;
    const y = d3.scaleLinear([0, d3.max(all, (p) => p.v) || 1], [H - 24, 12]).nice();
    const svg = d3.select(chartBox).append('svg').attr('width', '100%').attr('viewBox', `0 0 ${W} ${H}`);
    const yt = y.ticks(4);
    const probe = svg.append('text').attr('font-size', 11).text(num(d3.max(yt)));
    const left = Math.ceil(probe.node().getComputedTextLength()) + 10;
    probe.remove();
    const x = d3.scaleTime([d0, d1], [left, W - 70]);
    svg.append('g').selectAll('line').data(yt).join('line').attr('x1', left).attr('x2', W - 70).attr('y1', y).attr('y2', y).attr('stroke', 'var(--cds-chart-grid)');
    svg.append('g').selectAll('text').data(yt).join('text').attr('x', left - 6).attr('y', (t) => y(t) + 4).attr('text-anchor', 'end')
      .attr('font-size', 11).attr('fill', 'var(--color-fg-muted)').text((t) => num(t));
    const xt = x.ticks(Math.min(6, Math.max(2, Math.floor(W / 110))));
    svg.append('g').selectAll('text').data(xt).join('text').attr('x', x).attr('y', H - 6).attr('text-anchor', 'middle')
      .attr('font-size', 11).attr('fill', 'var(--color-fg-muted)').text(d3.timeFormat('%-m/%-d'));
    const ends = [];
    series.forEach((s) => {
      if (s.pts.length > 1) svg.append('path').attr('d', d3.line().x((p) => x(p.d)).y((p) => y(p.v))(s.pts)).attr('fill', 'none')
        .attr('stroke', s.color).attr('stroke-width', 2).attr('stroke-linecap', 'round').attr('stroke-linejoin', 'round');
      svg.append('g').selectAll('circle').data(s.pts).join('circle').attr('cx', (p) => x(p.d)).attr('cy', (p) => y(p.v)).attr('r', 3.5).attr('fill', s.color);
      const lp = s.pts[s.pts.length - 1];
      if (lp) ends.push({s, y: y(lp.v), x: x(lp.d)});
    });
    ends.sort((a, b) => a.y - b.y);
    for (let i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < 14) ends[i].y = ends[i - 1].y + 14;
    ends.forEach((e) => svg.append('text').attr('x', e.x + 8).attr('y', e.y + 4).attr('font-size', 11).attr('fill', e.s.color).text(e.s.name));
    const tip = document.createElement('div'); tip.className = 'om-tip'; tip.hidden = true; chartBox.append(tip);
    const days = Array.from(new Set(all.map((p) => p.day))).sort();
    svg.on('mousemove', (event) => {
      if (!days.length) return;
      const [mx] = d3.pointer(event);
      const t = x.invert(mx);
      const day = days.reduce((a, b) => Math.abs(new Date(b + 'T00:00:00') - t) < Math.abs(new Date(a + 'T00:00:00') - t) ? b : a);
      const hd = document.createElement('div'); hd.className = 'd'; hd.textContent = day;
      tip.replaceChildren(hd);
      series.forEach((s) => {
        const p = s.pts.find((q) => q.day === day);
        if (!p) return;
        const line = document.createElement('div');
        const dot = document.createElement('span'); dot.className = 'om-dot'; dot.style.background = s.color;
        line.append(dot, s.name + ' ' + num(p.v) + '회');
        tip.append(line);
      });
      tip.hidden = false;
      const bw = chartBox.clientWidth;
      tip.style.left = Math.max(0, Math.min(bw - tip.offsetWidth, (x(new Date(day + 'T00:00:00')) / W) * bw + 10)) + 'px';
      tip.style.top = '4px';
    });
    svg.on('mouseleave', () => { tip.hidden = true; });
  });

