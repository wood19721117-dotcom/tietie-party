const API_ROOT = '/api';
const STORAGE_KEYS = {
  profile: 'tietie.profile.v1',
  session: 'tietie.session.v1',
  clientId: 'tietie.client.v1',
};
const CLIENT_COOKIE = 'tietie_client';
const CLIENT_ID_PATTERN = /^[A-Za-z0-9_-]{12,80}$/;
const ROOM_CODE_LENGTH = 4;
const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

const INK = '#2E2A24';
const CREAM = '#FFF9EF';

const AVATARS = {
  panda: {
    label: '熊猫',
    bg: '#EADBC3',
    svg: `<svg viewBox="0 0 120 120" aria-hidden="true"><circle cx="28" cy="32" r="17" fill="${INK}"/><circle cx="92" cy="32" r="17" fill="${INK}"/><circle cx="28" cy="32" r="7" fill="#7A6A5D"/><circle cx="92" cy="32" r="7" fill="#7A6A5D"/><ellipse cx="60" cy="68" rx="43" ry="40" fill="${CREAM}" stroke="${INK}" stroke-width="4"/><ellipse cx="43" cy="63" rx="11" ry="14" fill="${INK}" transform="rotate(14 43 63)"/><ellipse cx="77" cy="63" rx="11" ry="14" fill="${INK}" transform="rotate(-14 77 63)"/><circle cx="45" cy="61" r="3.5" fill="${CREAM}"/><circle cx="75" cy="61" r="3.5" fill="${CREAM}"/><ellipse cx="60" cy="80" rx="7" ry="5" fill="${INK}"/><path d="M60 85v6M60 91c-4 5-10 4-12 0M60 91c4 5 10 4 12 0" fill="none" stroke="${INK}" stroke-width="3.5" stroke-linecap="round"/><circle cx="29" cy="82" r="6" fill="#F0A99A" opacity=".65"/><circle cx="91" cy="82" r="6" fill="#F0A99A" opacity=".65"/></svg>`,
  },
  fox: {
    label: '狐狸',
    bg: '#F3C998',
    svg: `<svg viewBox="0 0 120 120" aria-hidden="true"><path d="M23 58 17 21q2-9 11-4l25 13z" fill="#E9803D" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/><path d="M97 58 103 21q-2-9-11-4L67 30z" fill="#E9803D" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/><path d="M25 45 22 25l14 8zM95 45l3-20-14 8z" fill="#F7D5B0"/><path d="M23 62q0-19 19-25 18-6 36 0 19 6 19 25 1 20-15 32-22 16-44 0-16-12-15-32z" fill="#EC8A47" stroke="${INK}" stroke-width="4"/><path d="M24 72q11-3 22 10 9 6 14 5 5 1 14-5 11-13 22-10-3 17-18 26-18 13-36 0-15-9-18-26z" fill="#FFF4E4"/><circle cx="44" cy="61" r="4" fill="${INK}"/><circle cx="76" cy="61" r="4" fill="${INK}"/><path d="M55 73q5-3 10 0-2 6-5 7-3-1-5-7z" fill="${INK}"/><path d="M60 80v5M60 85c-4 4-9 4-11 0M60 85c4 4 9 4 11 0" fill="none" stroke="${INK}" stroke-width="3.5" stroke-linecap="round"/><circle cx="34" cy="82" r="5" fill="#F09C91" opacity=".7"/><circle cx="86" cy="82" r="5" fill="#F09C91" opacity=".7"/></svg>`,
  },
  bunny: {
    label: '兔子',
    bg: '#F0D5D8',
    svg: `<svg viewBox="0 0 120 120" aria-hidden="true"><ellipse cx="43" cy="31" rx="13" ry="28" fill="${CREAM}" stroke="${INK}" stroke-width="4" transform="rotate(-8 43 31)"/><ellipse cx="77" cy="31" rx="13" ry="28" fill="${CREAM}" stroke="${INK}" stroke-width="4" transform="rotate(8 77 31)"/><ellipse cx="43" cy="33" rx="6" ry="18" fill="#F0A9AA" transform="rotate(-8 43 33)"/><ellipse cx="77" cy="33" rx="6" ry="18" fill="#F0A9AA" transform="rotate(8 77 33)"/><ellipse cx="60" cy="72" rx="39" ry="36" fill="${CREAM}" stroke="${INK}" stroke-width="4"/><circle cx="46" cy="67" r="4" fill="${INK}"/><circle cx="74" cy="67" r="4" fill="${INK}"/><path d="M55 77q5-4 10 0-2 6-5 6-3 0-5-6z" fill="#E78A88"/><path d="M60 83v4M60 87c-3 4-8 4-10 0M60 87c3 4 8 4 10 0" fill="none" stroke="${INK}" stroke-width="3.5" stroke-linecap="round"/><circle cx="34" cy="81" r="6" fill="#F3B7B0" opacity=".65"/><circle cx="86" cy="81" r="6" fill="#F3B7B0" opacity=".65"/></svg>`,
  },
  bear: {
    label: '小熊',
    bg: '#E9D2AE',
    svg: `<svg viewBox="0 0 120 120" aria-hidden="true"><circle cx="27" cy="35" r="16" fill="#9A663C" stroke="${INK}" stroke-width="4"/><circle cx="93" cy="35" r="16" fill="#9A663C" stroke="${INK}" stroke-width="4"/><circle cx="27" cy="35" r="8" fill="#D5A374"/><circle cx="93" cy="35" r="8" fill="#D5A374"/><ellipse cx="60" cy="68" rx="43" ry="40" fill="#A97045" stroke="${INK}" stroke-width="4"/><ellipse cx="60" cy="83" rx="24" ry="18" fill="#F4DDBE"/><circle cx="46" cy="60" r="4" fill="${INK}"/><circle cx="74" cy="60" r="4" fill="${INK}"/><ellipse cx="60" cy="74" rx="8" ry="6" fill="${INK}"/><path d="M60 80v5M60 83c-4 5-9 4-11 0M60 83c4 5 9 4 11 0" fill="none" stroke="${INK}" stroke-width="3.5" stroke-linecap="round"/><circle cx="29" cy="78" r="5.5" fill="#D58E77" opacity=".7"/><circle cx="91" cy="78" r="5.5" fill="#D58E77" opacity=".7"/></svg>`,
  },
  frog: {
    label: '青蛙',
    bg: '#CFE0C4',
    svg: `<svg viewBox="0 0 120 120" aria-hidden="true"><circle cx="35" cy="39" r="18" fill="#73A866" stroke="${INK}" stroke-width="4"/><circle cx="85" cy="39" r="18" fill="#73A866" stroke="${INK}" stroke-width="4"/><circle cx="35" cy="40" r="10" fill="${CREAM}"/><circle cx="85" cy="40" r="10" fill="${CREAM}"/><circle cx="35" cy="42" r="4" fill="${INK}"/><circle cx="85" cy="42" r="4" fill="${INK}"/><ellipse cx="60" cy="72" rx="44" ry="36" fill="#82B874" stroke="${INK}" stroke-width="4"/><path d="M31 73q29 28 58 0" fill="none" stroke="${INK}" stroke-width="4" stroke-linecap="round"/><circle cx="27" cy="76" r="6" fill="#F1A495" opacity=".7"/><circle cx="93" cy="76" r="6" fill="#F1A495" opacity=".7"/><circle cx="45" cy="54" r="2.5" fill="#5F9557"/><circle cx="75" cy="54" r="2.5" fill="#5F9557"/></svg>`,
  },
  cat: {
    label: '小猫',
    bg: '#F1D7A6',
    svg: `<svg viewBox="0 0 120 120" aria-hidden="true"><path d="M24 54 18 21q1-9 10-4l23 16z" fill="#D9C8B8" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/><path d="M96 54 102 21q-1-9-10-4L69 33z" fill="#D9C8B8" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/><path d="M26 44 23 26l13 8zM94 44l3-18-13 8z" fill="#E8AAA0"/><ellipse cx="60" cy="69" rx="43" ry="39" fill="#E7D8C8" stroke="${INK}" stroke-width="4"/><path d="M48 36l3 11M60 34v12M72 36l-3 11" fill="none" stroke="#817264" stroke-width="4" stroke-linecap="round"/><circle cx="46" cy="66" r="4" fill="${INK}"/><circle cx="74" cy="66" r="4" fill="${INK}"/><path d="M55 75q5-3 10 0-2 6-5 6-3 0-5-6z" fill="#E78A88"/><path d="M60 81v4M60 85c-3 4-8 4-10 0M60 85c3 4 8 4 10 0" fill="none" stroke="${INK}" stroke-width="3.5" stroke-linecap="round"/><path d="M26 72l12 3M27 82l11-1M94 72l-12 3M93 82l-11-1" fill="none" stroke="${INK}" stroke-width="2.6" stroke-linecap="round"/><circle cx="34" cy="81" r="5" fill="#F3B7B0" opacity=".65"/><circle cx="86" cy="81" r="5" fill="#F3B7B0" opacity=".65"/></svg>`,
  },
  penguin: {
    label: '企鹅',
    bg: '#C8DDE4',
    svg: `<svg viewBox="0 0 120 120" aria-hidden="true"><ellipse cx="60" cy="68" rx="44" ry="43" fill="#3A414C" stroke="${INK}" stroke-width="4"/><path d="M60 92C42 88 29 74 31 56c2-17 21-19 29-4 8-15 27-13 29 4 2 18-11 32-29 36z" fill="${CREAM}"/><circle cx="48" cy="63" r="4" fill="${INK}"/><circle cx="72" cy="63" r="4" fill="${INK}"/><path d="M52 72q8-5 16 0-3 9-8 10-5-1-8-10z" fill="#F2A13F" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/><circle cx="36" cy="77" r="5" fill="#F19D93" opacity=".65"/><circle cx="84" cy="77" r="5" fill="#F19D93" opacity=".65"/></svg>`,
  },
  chick: {
    label: '小鸡',
    bg: '#F7E2A2',
    svg: `<svg viewBox="0 0 120 120" aria-hidden="true"><path d="M56 22q-3-9 5-12M60 24q6-10 13-6" fill="none" stroke="${INK}" stroke-width="4" stroke-linecap="round"/><ellipse cx="20" cy="82" rx="11" ry="18" fill="#F6CE5E" stroke="${INK}" stroke-width="4" transform="rotate(28 20 82)"/><ellipse cx="100" cy="82" rx="11" ry="18" fill="#F6CE5E" stroke="${INK}" stroke-width="4" transform="rotate(-28 100 82)"/><ellipse cx="60" cy="68" rx="43" ry="40" fill="#F6CE5E" stroke="${INK}" stroke-width="4"/><circle cx="46" cy="62" r="4" fill="${INK}"/><circle cx="74" cy="62" r="4" fill="${INK}"/><path d="M52 72q8-4 16 0-4 8-8 9-4-1-8-9z" fill="#EC8A47" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/><circle cx="32" cy="78" r="6" fill="#F1A08B" opacity=".7"/><circle cx="88" cy="78" r="6" fill="#F1A08B" opacity=".7"/></svg>`,
  },
  koala: {
    label: '考拉',
    bg: '#DCE7DF',
    svg: `<svg viewBox="0 0 120 120" aria-hidden="true"><circle cx="25" cy="36" r="20" fill="#9FADA5" stroke="${INK}" stroke-width="4"/><circle cx="95" cy="36" r="20" fill="#9FADA5" stroke="${INK}" stroke-width="4"/><circle cx="25" cy="36" r="11" fill="#DDE7DF"/><circle cx="95" cy="36" r="11" fill="#DDE7DF"/><ellipse cx="60" cy="69" rx="41" ry="39" fill="#AAB9B0" stroke="${INK}" stroke-width="4"/><circle cx="45" cy="63" r="4" fill="${INK}"/><circle cx="75" cy="63" r="4" fill="${INK}"/><ellipse cx="60" cy="76" rx="11" ry="14" fill="#443B35" stroke="${INK}" stroke-width="3"/><ellipse cx="57" cy="72" rx="3" ry="2.5" fill="#7A6E66"/><path d="M60 90v3M60 91c-4 4-9 3-11 0M60 91c4 4 9 3 11 0" fill="none" stroke="${INK}" stroke-width="3.5" stroke-linecap="round"/><circle cx="30" cy="82" r="6" fill="#EAA49A" opacity=".6"/><circle cx="90" cy="82" r="6" fill="#EAA49A" opacity=".6"/></svg>`,
  },
  tiger: {
    label: '老虎',
    bg: '#F6D3A3',
    svg: `<svg viewBox="0 0 120 120" aria-hidden="true"><circle cx="28" cy="35" r="17" fill="#DD7D31" stroke="${INK}" stroke-width="4"/><circle cx="92" cy="35" r="17" fill="#DD7D31" stroke="${INK}" stroke-width="4"/><circle cx="28" cy="35" r="8" fill="#F6C98F"/><circle cx="92" cy="35" r="8" fill="#F6C98F"/><ellipse cx="60" cy="69" rx="43" ry="40" fill="#F09A48" stroke="${INK}" stroke-width="4"/><path d="M31 48q6 1 11 4M34 38q5 1 9 5M89 48q-6 1-11 4M86 38q-5 1-9 5M48 31l2 10M60 30v11M72 31l-2 10" fill="none" stroke="#3E332C" stroke-width="4.5" stroke-linecap="round"/><ellipse cx="60" cy="82" rx="25" ry="19" fill="#FFF1D8"/><circle cx="46" cy="64" r="4" fill="${INK}"/><circle cx="74" cy="64" r="4" fill="${INK}"/><path d="M55 74q5-3 10 0-2 6-5 7-3-1-5-7z" fill="${INK}"/><path d="M60 81v5M60 86c-4 4-9 4-11 0M60 86c4 4 9 4 11 0" fill="none" stroke="${INK}" stroke-width="3.5" stroke-linecap="round"/><circle cx="31" cy="80" r="5.5" fill="#F4A08B" opacity=".65"/><circle cx="89" cy="80" r="5.5" fill="#F4A08B" opacity=".65"/></svg>`,
  },
  lion: {
    label: '小狮子',
    bg: '#F2D596',
    svg: `<svg viewBox="0 0 120 120" aria-hidden="true"><g fill="#C4833F" stroke="${INK}" stroke-width="4"><circle cx="60" cy="22" r="17"/><circle cx="35" cy="33" r="18"/><circle cx="85" cy="33" r="18"/><circle cx="21" cy="57" r="17"/><circle cx="99" cy="57" r="17"/><circle cx="29" cy="84" r="17"/><circle cx="91" cy="84" r="17"/><circle cx="60" cy="100" r="16"/></g><circle cx="33" cy="51" r="9" fill="#E8A05B" stroke="${INK}" stroke-width="3.5"/><circle cx="87" cy="51" r="9" fill="#E8A05B" stroke="${INK}" stroke-width="3.5"/><ellipse cx="60" cy="67" rx="33" ry="33" fill="#F2B66B" stroke="${INK}" stroke-width="4"/><ellipse cx="60" cy="81" rx="23" ry="17" fill="#FFE9C9"/><circle cx="47" cy="63" r="4" fill="${INK}"/><circle cx="73" cy="63" r="4" fill="${INK}"/><path d="M55 74q5-3 10 0-2 6-5 7-3-1-5-7z" fill="${INK}"/><path d="M60 81v4M60 85c-4 4-9 4-11 0M60 85c4 4 9 4 11 0" fill="none" stroke="${INK}" stroke-width="3.5" stroke-linecap="round"/><circle cx="35" cy="80" r="5" fill="#E88D77" opacity=".6"/><circle cx="85" cy="80" r="5" fill="#E88D77" opacity=".6"/></svg>`,
  },
  pig: {
    label: '小猪',
    bg: '#F5D5DE',
    svg: `<svg viewBox="0 0 120 120" aria-hidden="true"><path d="M32 43 25 24q8-5 15 0l8 12z" fill="#F3A3B2" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/><path d="M88 43 95 24q-8-5-15 0l-8 12z" fill="#F3A3B2" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/><path d="M28 35 27 27l6 4zM92 35l1-8-6 4z" fill="#F8C1C9"/><ellipse cx="60" cy="68" rx="43" ry="40" fill="#F6ABB9" stroke="${INK}" stroke-width="4"/><circle cx="46" cy="61" r="4" fill="${INK}"/><circle cx="74" cy="61" r="4" fill="${INK}"/><ellipse cx="60" cy="79" rx="20" ry="15" fill="#FBD0D7" stroke="${INK}" stroke-width="3.5"/><ellipse cx="53" cy="79" rx="3" ry="4.8" fill="${INK}"/><ellipse cx="67" cy="79" rx="3" ry="4.8" fill="${INK}"/><path d="M49 97q11 7 22 0" fill="none" stroke="${INK}" stroke-width="3.5" stroke-linecap="round"/><circle cx="29" cy="83" r="6" fill="#F08B9B" opacity=".6"/><circle cx="91" cy="83" r="6" fill="#F08B9B" opacity=".6"/></svg>`,
  },
  whale: {
    label: '小鲸鱼',
    bg: '#CFE3ED',
    svg: `<svg viewBox="0 0 120 120" aria-hidden="true"><path d="M60 39q-4-12 4-19M66 39q7-10 15-5" fill="none" stroke="${INK}" stroke-width="4" stroke-linecap="round"/><circle cx="53" cy="19" r="3.5" fill="#9CC9DD" stroke="${INK}" stroke-width="2"/><circle cx="81" cy="29" r="3" fill="#9CC9DD" stroke="${INK}" stroke-width="2"/><ellipse cx="60" cy="72" rx="45" ry="35" fill="#83B5CE" stroke="${INK}" stroke-width="4"/><path d="M20 78c8 22 24 29 40 29s32-7 40-29c-26 13-54 13-80 0z" fill="#FFF4E4"/><circle cx="42" cy="66" r="4" fill="${INK}"/><circle cx="78" cy="66" r="4" fill="${INK}"/><path d="M51 77q9 7 18 0" fill="none" stroke="${INK}" stroke-width="3.5" stroke-linecap="round"/><path d="M93 85q15 5 10 16-13 0-17-9z" fill="#6FA4BF" stroke="${INK}" stroke-width="3.5" stroke-linejoin="round"/><circle cx="30" cy="77" r="5" fill="#F5A6B4" opacity=".6"/><circle cx="90" cy="77" r="5" fill="#F5A6B4" opacity=".6"/></svg>`,
  },
  monkey: {
    label: '小猴子',
    bg: '#EED4AF',
    svg: `<svg viewBox="0 0 120 120" aria-hidden="true"><circle cx="24" cy="59" r="16" fill="#B97C4D" stroke="${INK}" stroke-width="4"/><circle cx="96" cy="59" r="16" fill="#B97C4D" stroke="${INK}" stroke-width="4"/><circle cx="24" cy="59" r="9" fill="#E6B58A"/><circle cx="96" cy="59" r="9" fill="#E6B58A"/><ellipse cx="60" cy="69" rx="41" ry="40" fill="#B97C4D" stroke="${INK}" stroke-width="4"/><path d="M60 39c-15 0-25 10-25 21 0 5 5 6 10 5 6-2 10-6 15-6s9 4 15 6c5 1 10 0 10-5 0-11-10-21-25-21z" fill="#F6D7B4"/><circle cx="47" cy="61" r="4" fill="${INK}"/><circle cx="73" cy="61" r="4" fill="${INK}"/><ellipse cx="60" cy="77" rx="24" ry="19" fill="#F4D2AD"/><ellipse cx="55" cy="75" rx="2.6" ry="3.8" fill="${INK}"/><ellipse cx="65" cy="75" rx="2.6" ry="3.8" fill="${INK}"/><path d="M49 86q11 8 22 0" fill="none" stroke="${INK}" stroke-width="3.5" stroke-linecap="round"/><circle cx="32" cy="81" r="5.5" fill="#E58F78" opacity=".6"/><circle cx="88" cy="81" r="5.5" fill="#E58F78" opacity=".6"/></svg>`,
  },
  sheep: {
    label: '小绵羊',
    bg: '#E7DFD0',
    svg: `<svg viewBox="0 0 120 120" aria-hidden="true"><g fill="#FFF7E9" stroke="${INK}" stroke-width="4"><circle cx="35" cy="42" r="19"/><circle cx="60" cy="30" r="21"/><circle cx="85" cy="42" r="19"/><circle cx="22" cy="67" r="16"/><circle cx="98" cy="67" r="16"/><circle cx="36" cy="94" r="16"/><circle cx="84" cy="94" r="16"/><circle cx="60" cy="101" r="15"/></g><ellipse cx="24" cy="73" rx="11" ry="16" fill="#E7B1A1" stroke="${INK}" stroke-width="4" transform="rotate(-28 24 73)"/><ellipse cx="96" cy="73" rx="11" ry="16" fill="#E7B1A1" stroke="${INK}" stroke-width="4" transform="rotate(28 96 73)"/><ellipse cx="60" cy="70" rx="31" ry="30" fill="#F7E4CE" stroke="${INK}" stroke-width="4"/><circle cx="48" cy="65" r="4" fill="${INK}"/><circle cx="72" cy="65" r="4" fill="${INK}"/><ellipse cx="60" cy="77" rx="7" ry="5" fill="${INK}"/><path d="M60 82v4M60 86c-3 4-8 4-10 0M60 86c3 4 8 4 10 0" fill="none" stroke="${INK}" stroke-width="3.5" stroke-linecap="round"/><circle cx="37" cy="79" r="5" fill="#F0A8A0" opacity=".6"/><circle cx="83" cy="79" r="5" fill="#F0A8A0" opacity=".6"/></svg>`,
  },
  deer: {
    label: '小鹿',
    bg: '#EBD9BC',
    svg: `<svg viewBox="0 0 120 120" aria-hidden="true"><path d="M44 40q-7-12-13-15M36 31 26 30M44 35l2-12M76 40q7-12 13-15M84 31l10-1M76 35l-2-12" fill="none" stroke="#7A5434" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"/><ellipse cx="24" cy="58" rx="14" ry="8.5" fill="#D89B66" stroke="${INK}" stroke-width="4" transform="rotate(-28 24 58)"/><ellipse cx="96" cy="58" rx="14" ry="8.5" fill="#D89B66" stroke="${INK}" stroke-width="4" transform="rotate(28 96 58)"/><ellipse cx="25" cy="59" rx="7" ry="3.5" fill="#F4C7B1" transform="rotate(-28 25 59)"/><ellipse cx="95" cy="59" rx="7" ry="3.5" fill="#F4C7B1" transform="rotate(28 95 59)"/><ellipse cx="60" cy="70" rx="38" ry="37" fill="#D59A65" stroke="${INK}" stroke-width="4"/><circle cx="46" cy="54" r="3.5" fill="#FFF1D9"/><circle cx="60" cy="48" r="4" fill="#FFF1D9"/><circle cx="74" cy="54" r="3.5" fill="#FFF1D9"/><ellipse cx="60" cy="84" rx="23" ry="18" fill="#FCE8D2"/><circle cx="47" cy="66" r="4" fill="${INK}"/><circle cx="73" cy="66" r="4" fill="${INK}"/><ellipse cx="60" cy="79" rx="6.5" ry="4.5" fill="${INK}"/><path d="M60 83v4M60 87c-3 4-8 4-10 0M60 87c3 4 8 4 10 0" fill="none" stroke="${INK}" stroke-width="3.5" stroke-linecap="round"/><circle cx="34" cy="81" r="5.5" fill="#EBA38E" opacity=".6"/><circle cx="86" cy="81" r="5.5" fill="#EBA38E" opacity=".6"/></svg>`,
  },
};
const AVATAR_IDS = Object.keys(AVATARS);

const ICONS = {
  share: `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="18" cy="5" r="2.6"/><circle cx="6" cy="12" r="2.6"/><circle cx="18" cy="19" r="2.6"/><path d="m8.3 10.7 7.4-4.3M8.3 13.3l7.4 4.3"/></svg>`,
  leave: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 5H6.5A1.5 1.5 0 0 0 5 6.5v11A1.5 1.5 0 0 0 6.5 19H10"/><path d="M14.5 8.5 18 12l-3.5 3.5M18 12H9.5"/></svg>`,
  close: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg>`,
  copy: `<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8.5" y="8.5" width="10.5" height="11" rx="2"/><path d="M15.5 8.5V6.8A1.8 1.8 0 0 0 13.7 5H6.8A1.8 1.8 0 0 0 5 6.8v7.9a1.8 1.8 0 0 0 1.8 1.8h1.7"/></svg>`,
  link: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 14.5a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1.4 1.4"/><path d="M14 9.5a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1.4-1.4"/></svg>`,
  arrow: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h13M13 6.5 18.5 12 13 17.5"/></svg>`,
  camera: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8.5h3l1.4-2.2h7.2L17 8.5h3v10H4z"/><circle cx="12" cy="13.5" r="3.2"/></svg>`,
  refresh: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 8.5V4.5m0 0h-4m4 0-2.5 2.6A7.5 7.5 0 1 0 19.5 14"/></svg>`,
  crown: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m4 18 1.6-9 4.6 3.5L12 6l1.8 6.5L18.4 9 20 18z" fill="currentColor" stroke="none"/></svg>`,
  spark: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3 1.9 5.6L19.5 10l-5.6 1.9L12 17.5l-1.9-5.6L4.5 10l5.6-1.4z" fill="currentColor" stroke="none"/><path d="m19 16 .8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z" fill="currentColor" stroke="none"/></svg>`,
  chat: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6.5h11v8H9.5L6 17v-2.5H4z"/><path d="M15 10h5v6h-2v2l-2.5-2H10v-1.5"/><circle cx="8" cy="10.5" r=".8" fill="currentColor" stroke="none"/><circle cx="11" cy="10.5" r=".8" fill="currentColor" stroke="none"/></svg>`,
  upload: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 16V5m0 0L8 9m4-4 4 4M5 16v2.5h14V16"/></svg>`,
  rosette: `<svg viewBox="0 0 64 64" aria-hidden="true"><path d="m32 5 6.6 6.2 8.8-1.6 2.8 8.5 8 3.8-2.4 8.7L59 40l-6.2 6.6 1.6 8.8-8.5 2.8-3.8 8-8.7-2.4L24 59l-6.6-6.2-8.8 1.6-2.8-8.5-8-3.8 2.4-8.7L-3 24l6.2-6.6-1.6-8.8 8.5-2.8 3.8-8 8.7 2.4z" fill="#F2B84B" stroke="#2E2A24" stroke-width="3" stroke-linejoin="round" transform="translate(4 2) scale(.92)"/><circle cx="32" cy="32" r="17" fill="#FFF9EF" stroke="#2E2A24" stroke-width="3"/><path d="m32 21 3.2 6.6 7.3 1-5.3 5.1 1.3 7.2L32 37.5l-6.5 3.4 1.3-7.2-5.3-5.1 7.3-1z" fill="#E8633A" stroke="#2E2A24" stroke-width="2" stroke-linejoin="round"/></svg>`,
};

const ui = {
  config: { wechatOAuth: false, publicUrl: null },
  profile: { name: '', avatar: 'preset:panda' },
  home: {
    tab: 'create',
    name: '',
    avatar: 'preset:panda',
    code: '',
    invite: false,
    error: '',
    busy: false,
  },
  room: null,
  me: null,
  modal: null,
  connected: true,
  sse: null,
  sseErrors: 0,
  pollTimer: null,
  toastTimer: null,
  busyGuess: false,
  leaving: false,
  pendingAction: false,
  clientId: '',
};

// ------------------------------------------------------------------ 基础工具

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (char) => {
    if (char === '&') return '&amp;';
    if (char === '<') return '&lt;';
    if (char === '>') return '&gt;';
    if (char === '"') return '&quot;';
    return '&#39;';
  });
}

function normalizeCode(value) {
  return String(value ?? '').trim().toUpperCase();
}

function cleanName(value) {
  return String(value ?? '').replace(/\s+/g, ' ').trim();
}

function readStorage(key) {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeStorage(key, value) {
  try {
    if (value === null || value === undefined) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* 隐私模式下存不了也不影响本局游戏 */
  }
}

function readCookie(name) {
  try {
    const prefix = `${name}=`;
    const row = document.cookie.split('; ').find((part) => part.startsWith(prefix));
    return row ? decodeURIComponent(row.slice(prefix.length)) : '';
  } catch {
    return '';
  }
}

/**
 * 浏览器级匿名标识：在发入座请求之前就生成并保存（localStorage + cookie 兜底），
 * 这样请求超时/响应丢失/刷新/只丢 session 后重试，服务端都能接回同一个座位，不会再冒出一个新 ID。
 */
function ensureClientId() {
  if (ui.clientId) return ui.clientId;
  let id = readStorage(STORAGE_KEYS.clientId);
  if (typeof id !== 'string' || !CLIENT_ID_PATTERN.test(id)) id = readCookie(CLIENT_COOKIE);
  if (typeof id !== 'string' || !CLIENT_ID_PATTERN.test(id)) {
    const bytes = new Uint8Array(18);
    if (window.crypto?.getRandomValues) {
      window.crypto.getRandomValues(bytes);
    } else {
      for (let index = 0; index < bytes.length; index += 1) bytes[index] = Math.floor(Math.random() * 256);
    }
    id = [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');
  }
  ui.clientId = id;
  writeStorage(STORAGE_KEYS.clientId, id);
  try {
    const secure = window.location.protocol === 'https:' ? '; Secure' : '';
    document.cookie = `${CLIENT_COOKIE}=${encodeURIComponent(id)}; Max-Age=31536000; Path=/; SameSite=Lax${secure}`;
  } catch {
    /* cookie 存不了也不影响 localStorage 里的备份 */
  }
  return id;
}

function clearSession(code = null) {
  const session = readStorage(STORAGE_KEYS.session);
  if (!session) return;
  if (code === null || session.roomCode === code) writeStorage(STORAGE_KEYS.session, null);
}

function friendlyError(error) {
  if (error && error.code) return error.message || '出了点小问题，再试一次吧';
  return '连不上牌桌，检查一下网络吧';
}

async function api(path, { method = 'GET', body = undefined, signal = undefined } = {}) {
  let response;
  try {
    response = await fetch(path, {
      method,
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal,
    });
  } catch (cause) {
    const error = new Error('连不上牌桌，检查一下网络吧');
    error.cause = cause;
    throw error;
  }
  let data = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }
  if (!response.ok) {
    const error = new Error(data?.error?.message || `请求没有成功（${response.status}）`);
    error.code = data?.error?.code || 'HTTP_ERROR';
    error.status = response.status;
    throw error;
  }
  return data;
}

function randomIndex(max) {
  if (window.crypto?.getRandomValues) {
    const values = new Uint32Array(1);
    window.crypto.getRandomValues(values);
    return values[0] % max;
  }
  return Math.floor(Math.random() * max);
}

function presetIdFromAvatar(avatar) {
  if (typeof avatar !== 'string' || !avatar.startsWith('preset:')) return null;
  const id = avatar.slice('preset:'.length);
  return AVATARS[id] ? id : null;
}

function avatarHTML(avatar, extraClass = '') {
  const id = presetIdFromAvatar(avatar);
  if (id) {
    const preset = AVATARS[id];
    return `<span class="avatar avatar--preset ${extraClass}" style="--avatar-bg:${preset.bg}"><span class="avatar-art">${preset.svg}</span></span>`;
  }
  if (typeof avatar === 'string' && /^data:image\/(?:jpeg|png|webp);base64,/.test(avatar)) {
    return `<span class="avatar avatar--photo ${extraClass}"><img src="${esc(avatar)}" alt="" draggable="false"></span>`;
  }
  return avatarHTML('preset:panda', extraClass);
}

function brandHTML(compact = false) {
  return `<div class="brand${compact ? ' brand--compact' : ''}">
    <span class="brand-mark" aria-hidden="true"><span class="brand-mark-inner">贴</span></span>
    <span class="brand-text"><strong>贴贴猜词</strong>${compact ? '' : '<small>朋友隔空 · 一起猜词</small>'}</span>
  </div>`;
}

function packById(id) {
  return (ui.room?.packs || []).find((pack) => pack.id === id) || ui.room?.pack || null;
}

function inviteLink(code) {
  const base = (ui.config.publicUrl || window.location.origin).replace(/\/+$/, '');
  return `${base}/?room=${encodeURIComponent(code)}`;
}

function isLocalInviteUrl(link) {
  try {
    const hostname = new URL(link).hostname;
    return ['localhost', '127.0.0.1', '0.0.0.0', '[::1]'].includes(hostname);
  } catch {
    return false;
  }
}

function prefersReducedMotion() {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

// ------------------------------------------------------------------ Toast 与复制

function showToast(message) {
  const root = $('#toast-root');
  if (!root) return;
  window.clearTimeout(ui.toastTimer);
  root.innerHTML = '';
  const toast = document.createElement('div');
  toast.className = 'toast';
  toast.textContent = message;
  root.append(toast);
  window.requestAnimationFrame(() => toast.classList.add('is-visible'));
  ui.toastTimer = window.setTimeout(() => {
    toast.classList.remove('is-visible');
    window.setTimeout(() => toast.remove(), 200);
  }, 2800);
}

async function copyText(text) {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      /* 某些微信内置浏览器会拒绝异步剪贴板，继续走兜底方案 */
    }
  }
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.top = '-1000px';
  textarea.style.opacity = '0';
  document.body.append(textarea);
  textarea.select();
  textarea.setSelectionRange(0, textarea.value.length);
  let copied = false;
  try {
    copied = document.execCommand('copy');
  } catch {
    copied = false;
  }
  textarea.remove();
  return copied;
}

// ------------------------------------------------------------------ 首页

function setupHomeFromProfile() {
  ui.home.name = ui.profile.name || '';
  ui.home.avatar = ui.profile.avatar || 'preset:panda';
}

function captureHomeFields() {
  const nameInput = $('#name-input');
  if (nameInput) ui.home.name = nameInput.value;
  const codeInput = $('#code-input');
  if (codeInput) ui.home.code = normalizeCode(codeInput.value);
}

function renderHome() {
  document.body.dataset.view = 'home';
  closeEvents();
  ui.room = null;
  ui.me = null;
  ui.connected = true;
  renderOverlay();
  const { tab, name, avatar, code, invite, error, busy } = ui.home;
  const isJoin = tab === 'join';
  const oauthHref = `/auth/wechat?next=${encodeURIComponent(window.location.pathname + window.location.search)}`;
  const previewAvatarFox = avatarHTML('preset:fox', 'avatar--preview');
  const previewAvatarPanda = avatarHTML('preset:panda', 'avatar--preview');
  const previewAvatarBunny = avatarHTML('preset:bunny', 'avatar--preview');
  $('#app').innerHTML = `
    <div class="home">
      <div class="home-bg" aria-hidden="true">
        <span class="blob blob--sun"></span>
        <span class="blob blob--sage"></span>
        <span class="blob blob--coral"></span>
        <span class="dot-grid dot-grid--a"></span>
        <span class="dot-grid dot-grid--b"></span>
        <svg class="squiggle squiggle--a" viewBox="0 0 120 44" fill="none"><path d="M4 27C21 2 36 43 55 20S91 6 116 28" stroke="currentColor" stroke-width="5" stroke-linecap="round"/></svg>
        <svg class="squiggle squiggle--b" viewBox="0 0 70 70" fill="none"><path d="m35 5 7.6 20.4L64 33l-21.4 7.6L35 62l-7.6-21.4L6 33l21.4-7.6z" stroke="currentColor" stroke-width="4" stroke-linejoin="round"/></svg>
      </div>

      <header class="home-nav">
        ${brandHTML(false)}
        <div class="nav-note"><span class="ping" aria-hidden="true"></span>好友异地 · 实时同玩</div>
      </header>

      <main class="home-main">
        <section class="hero" aria-labelledby="hero-title">
          <p class="eyebrow"><span class="eyebrow-tag">不用下载</span>点开链接，就能上桌</p>
          <h1 id="hero-title">看得见朋友的，<br><span class="hero-mark">猜不中</span>自己的。</h1>
          <p class="hero-sub">把词贴在额头上，问朋友几个“是或不是”，<br class="desktop-break">再在词板上把不可能的答案一张张按灭。</p>

          <div class="hero-preview" aria-hidden="true">
            <span class="preview-note">别人都看得见，就你看不见</span>
            <div class="preview-row">
              <div class="preview-seat preview-seat--a">
                <div class="preview-card"><span>火锅</span></div>
                <div class="preview-avatar">${previewAvatarFox}</div>
                <div class="preview-name">阿橘</div>
              </div>
              <div class="preview-seat preview-seat--b">
                <div class="preview-card"><span>长颈鹿</span></div>
                <div class="preview-avatar">${previewAvatarPanda}</div>
                <div class="preview-name">小鹿</div>
              </div>
              <div class="preview-seat preview-seat--c">
                <div class="preview-self-tag">你</div>
                <div class="preview-avatar">${previewAvatarBunny}</div>
                <div class="preview-name">团子</div>
              </div>
            </div>
            <svg class="preview-arrow" viewBox="0 0 80 46" fill="none"><path d="M5 10c20 0 35 8 43 25" stroke="currentColor" stroke-width="3" stroke-linecap="round"/><path d="m38 31 11 5 6-11" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>
          </div>
        </section>

        <section class="entry-card" aria-labelledby="entry-title">
          <div class="entry-head">
            <span class="step-sticker">先入座</span>
            <h2 id="entry-title">怎么称呼你？</h2>
            <p>头像和名字会显示在牌桌上</p>
          </div>

          <div class="profile-row">
            <button type="button" class="avatar-picker" data-action="cycle-avatar" aria-label="换一个默认头像" title="换一个默认头像">
              ${avatarHTML(avatar, 'avatar--picker')}
              <span class="picker-badge">${ICONS.refresh}</span>
            </button>
            <div class="profile-fields">
              <label class="field-label" for="name-input">昵称</label>
              <input id="name-input" class="text-input" type="text" maxlength="12" autocomplete="nickname" enterkeyhint="done" placeholder="例如：小橘" value="${esc(name)}">
              <div class="avatar-actions">
                <label class="mini-link upload-link" for="avatar-file">${ICONS.camera}<span>从相册选头像</span></label>
                <input id="avatar-file" class="sr-only" type="file" accept="image/*">
                ${ui.config.wechatOAuth ? `<a class="mini-link wechat-link" href="${esc(oauthHref)}">${ICONS.chat}<span>用微信头像和昵称</span></a>` : ''}
              </div>
            </div>
          </div>

          <div class="entry-tabs" role="tablist" aria-label="选择开桌或加入">
            <button type="button" class="entry-tab${!isJoin ? ' is-active' : ''}" role="tab" aria-selected="${!isJoin}" data-action="home-tab" data-tab="create">开一桌</button>
            <button type="button" class="entry-tab${isJoin ? ' is-active' : ''}" role="tab" aria-selected="${isJoin}" data-action="home-tab" data-tab="join">加入好友的桌</button>
          </div>

          <form id="entry-form" class="entry-form" novalidate>
            ${isJoin ? `
              ${invite ? `<div class="invite-banner"><span class="ping" aria-hidden="true"></span>你收到了一张入桌邀请，房间 <strong>${esc(code || '····')}</strong></div>` : ''}
              <label class="field-label" for="code-input">4 位房间码</label>
              <input id="code-input" class="text-input code-input" type="text" inputmode="text" maxlength="${ROOM_CODE_LENGTH}" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="例如 K7MP" value="${esc(code)}">
              <p class="form-note">${
                code
                  ? '确认一下房间码，点下面按钮就入座。'
                  : '向已经在屋里的朋友要一下房间码，是 4 位大写字母和数字。'
              }</p>
            ` : `
              <p class="form-note form-note--create">创建后会直接进入牌桌大厅，把房间码或邀请链接发给朋友就行。</p>
            `}
            <p class="form-error" role="alert" ${error ? '' : 'hidden'}>${esc(error)}</p>
            <button type="submit" class="btn btn--primary btn--xl entry-submit" ${busy ? 'disabled' : ''}>
              <span>${busy ? '正在入座…' : isJoin ? '加入这一桌' : '开一桌，等朋友来'}</span>${ICONS.arrow}
            </button>
          </form>

          <div class="entry-foot">
            <span class="entry-foot-dot" aria-hidden="true"></span>
            <span>${isJoin ? '同一桌最多 8 人 · 不用注册' : '一桌 2–8 人 · 好友不在身边也能玩'}</span>
          </div>
        </section>
      </main>

      <footer class="home-footer">贴贴猜词 <span>·</span> 规则很简单，快乐很直接</footer>
    </div>
  `;
}

function switchHomeTab(tab) {
  if (ui.home.busy || (tab !== 'create' && tab !== 'join')) return;
  captureHomeFields();
  ui.home.tab = tab;
  ui.home.error = '';
  renderHome();
}

function cycleAvatar() {
  if (ui.home.busy) return;
  captureHomeFields();
  const current = presetIdFromAvatar(ui.home.avatar);
  const currentIndex = Math.max(0, AVATAR_IDS.indexOf(current || 'panda'));
  const nextId = AVATAR_IDS[(currentIndex + 1 + randomIndex(Math.max(1, AVATAR_IDS.length - 1))) % AVATAR_IDS.length];
  ui.home.avatar = nextId === current && AVATAR_IDS.length > 1
    ? AVATAR_IDS[(currentIndex + 1) % AVATAR_IDS.length]
    : `preset:${nextId}`;
  renderHome();
}

async function handleAvatarFile(file) {
  if (!file) return;
  if (!file.type.startsWith('image/')) {
    showToast('请选一张图片当头像');
    return;
  }
  if (file.size > 15 * 1024 * 1024) {
    showToast('这张图片有点大，换一张小一点的吧');
    return;
  }
  captureHomeFields();
  try {
    const avatar = await imageFileToAvatar(file);
    ui.home.avatar = avatar;
    ui.home.error = '';
    renderHome();
    showToast('头像换好啦');
  } catch {
    showToast('这张图片读不出来，换一张试试');
  }
}

function imageFileToAvatar(file) {
  return new Promise((resolveAvatar, rejectAvatar) => {
    const objectUrl = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      try {
        const sourceSize = Math.min(image.naturalWidth, image.naturalHeight);
        if (!sourceSize) throw new Error('empty image');
        const sx = (image.naturalWidth - sourceSize) / 2;
        const sy = (image.naturalHeight - sourceSize) / 2;
        const render = (size) => {
          const canvas = document.createElement('canvas');
          canvas.width = size;
          canvas.height = size;
          const ctx = canvas.getContext('2d');
          ctx.fillStyle = '#FFF9EF';
          ctx.fillRect(0, 0, size, size);
          ctx.drawImage(image, sx, sy, sourceSize, sourceSize, 0, 0, size, size);
          return canvas;
        };
        let size = 160;
        let canvas = render(size);
        let dataUrl = canvas.toDataURL('image/jpeg', 0.84);
        for (const quality of [0.78, 0.7, 0.62, 0.55]) {
          if (dataUrl.length <= 90_000) break;
          dataUrl = canvas.toDataURL('image/jpeg', quality);
        }
        if (dataUrl.length > 90_000) {
          size = 128;
          canvas = render(size);
          dataUrl = canvas.toDataURL('image/jpeg', 0.62);
        }
        if (dataUrl.length > 110_000) throw new Error('avatar too large');
        resolveAvatar(dataUrl);
      } catch (error) {
        rejectAvatar(error);
      } finally {
        URL.revokeObjectURL(objectUrl);
      }
    };
    image.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      rejectAvatar(new Error('image decode failed'));
    };
    image.src = objectUrl;
  });
}

async function submitHome(event) {
  event.preventDefault();
  if (ui.home.busy) return;
  captureHomeFields();
  const name = cleanName(ui.home.name);
  const tab = ui.home.tab;
  const code = normalizeCode(ui.home.code);
  if (!name) {
    ui.home.error = '先给自己起个名字吧，朋友们才知道是谁来了';
    renderHome();
    const input = $('#name-input');
    input?.focus();
    return;
  }
  if (tab === 'join' && (code.length !== ROOM_CODE_LENGTH || ![...code].every((ch) => ROOM_CODE_ALPHABET.includes(ch)))) {
    ui.home.error = '房间码是 4 位大写字母和数字，再核对一下吧';
    renderHome();
    const input = $('#code-input');
    input?.focus();
    return;
  }

  ui.home.busy = true;
  ui.home.error = '';
  renderHome();
  try {
    const clientId = ensureClientId();
    let data;
    if (tab === 'join') {
      // 如果这个房间原本就有会话，优先带着 playerId 回去（旧座位自动恢复）；
      // 同时始终带 clientId，响应丢失后重发也不会多出一个新座位。
      const session = readStorage(STORAGE_KEYS.session);
      const resumeId = session?.roomCode === code && session.playerId ? session.playerId : '';
      const joinBody = (playerId) => ({
        name,
        avatar: ui.home.avatar,
        clientId,
        ...(playerId ? { playerId } : {}),
      });
      try {
        data = await api(`${API_ROOT}/rooms/${encodeURIComponent(code)}/join`, {
          method: 'POST',
          body: joinBody(resumeId),
        });
      } catch (error) {
        if (resumeId && error.code === 'PLAYER_NOT_FOUND') {
          clearSession(code);
          data = await api(`${API_ROOT}/rooms/${encodeURIComponent(code)}/join`, {
            method: 'POST',
            body: joinBody(''),
          });
        } else {
          throw error;
        }
      }
    } else {
      data = await api(`${API_ROOT}/rooms`, {
        method: 'POST',
        body: { name, avatar: ui.home.avatar, clientId },
      });
    }
    ui.home.busy = false;
    const seated = data.state.players.find((player) => player.id === data.playerId);
    ui.profile = {
      name: seated?.name || name,
      avatar: seated?.avatar || ui.home.avatar,
    };
    writeStorage(STORAGE_KEYS.profile, ui.profile);
    ui.home.code = code;
    ui.home.invite = tab === 'join';
    enterRoom(data);
  } catch (error) {
    ui.home.busy = false;
    ui.home.error = friendlyError(error);
    renderHome();
  }
}

// ------------------------------------------------------------------ 进入 / 离开房间

function enterRoom(data) {
  if (!data?.state || !data.playerId || !data.roomCode) return;
  ui.room = data.state;
  ui.me = { roomCode: data.roomCode, playerId: data.playerId };
  writeStorage(STORAGE_KEYS.session, ui.me);
  ui.modal = null;
  ui.busyGuess = false;
  ui.leaving = false;
  ui.pendingAction = false;
  ui.connected = true;
  ui.sseErrors = 0;
  stopPolling();
  const url = new URL(window.location.href);
  url.search = '';
  url.searchParams.set('room', data.roomCode);
  history.replaceState(null, '', url.pathname + url.search);
  renderRoom();
  connectEvents();
  window.scrollTo({ top: 0, behavior: 'auto' });
}

function handleGone(message = '这一桌已经散场啦') {
  if (!ui.me && !ui.room) return;
  const code = ui.me?.roomCode || ui.room?.code || null;
  closeEvents();
  clearSession(code);
  ui.room = null;
  ui.me = null;
  ui.modal = null;
  ui.busyGuess = false;
  ui.leaving = false;
  ui.pendingAction = false;
  history.replaceState(null, '', window.location.pathname);
  setupHomeFromProfile();
  ui.home.tab = 'create';
  ui.home.code = '';
  ui.home.invite = false;
  ui.home.error = '';
  ui.home.busy = false;
  renderHome();
  showToast(message);
}

async function doLeave() {
  const me = ui.me;
  const code = me?.roomCode || ui.room?.code || null;
  if (me && code) {
    try {
      await api(`${API_ROOT}/rooms/${encodeURIComponent(code)}/action`, {
        method: 'POST',
        body: { playerId: me.playerId, type: 'leave' },
      });
    } catch {
      /* 网络已经断了也允许本地离开；服务端会在连接关闭后更新座位 */
    }
  }
  closeEvents();
  clearSession(code);
  ui.room = null;
  ui.me = null;
  ui.modal = null;
  ui.busyGuess = false;
  ui.leaving = false;
  ui.pendingAction = false;
  const base = window.location.pathname === '/' ? '/' : '/';
  history.replaceState(null, '', base);
  setupHomeFromProfile();
  ui.home.tab = 'create';
  ui.home.code = '';
  ui.home.invite = false;
  ui.home.error = '';
  ui.home.busy = false;
  renderHome();
  window.scrollTo({ top: 0, behavior: 'auto' });
  showToast('已离开这一桌');
}

// ------------------------------------------------------------------ SSE / 轮询

function closeEvents() {
  if (ui.sse) {
    const es = ui.sse;
    ui.sse = null;
    es.close();
  }
  stopPolling();
}

function stopPolling() {
  if (ui.pollTimer) {
    window.clearInterval(ui.pollTimer);
    ui.pollTimer = null;
  }
}

function startPolling() {
  if (ui.pollTimer || !ui.me) return;
  ui.pollTimer = window.setInterval(() => {
    if (document.visibilityState !== 'hidden') pollState();
  }, 2500);
  pollState();
}

async function pollState() {
  const me = ui.me;
  if (!me) return;
  try {
    const data = await api(
      `${API_ROOT}/rooms/${encodeURIComponent(me.roomCode)}?playerId=${encodeURIComponent(me.playerId)}`,
    );
    if (ui.me !== me) return;
    ui.connected = true;
    applyState(data.state);
    updateConnectionUI();
  } catch (error) {
    if (ui.me !== me) return;
    if (error.status === 404) {
      handleGone(error.code === 'ROOM_NOT_FOUND' ? '这个房间已经散场啦' : (error.message || '这个座位已经不在了'));
      return;
    }
    ui.connected = false;
    updateConnectionUI();
  }
}

function connectEvents() {
  closeEvents();
  if (!ui.me) return;
  if (typeof EventSource === 'undefined') {
    startPolling();
    return;
  }
  const me = ui.me;
  const es = new EventSource(
    `${API_ROOT}/events?room=${encodeURIComponent(me.roomCode)}&playerId=${encodeURIComponent(me.playerId)}`,
  );
  ui.sse = es;
  ui.connected = true;

  es.onopen = () => {
    if (ui.sse !== es) return;
    ui.connected = true;
    ui.sseErrors = 0;
    stopPolling();
    updateConnectionUI();
  };

  es.addEventListener('state', (event) => {
    if (ui.sse !== es) return;
    try {
      const next = JSON.parse(event.data);
      ui.connected = true;
      applyState(next);
      updateConnectionUI();
    } catch {
      /* 忽略格式有误的单条消息，连接仍会继续 */
    }
  });

  es.addEventListener('notice', (event) => {
    if (ui.sse !== es || !ui.me) return;
    try {
      const notice = JSON.parse(event.data);
      if (notice.type === 'wrong' && notice.playerId !== ui.me.playerId) {
        showToast(`${notice.name} 猜「${notice.word}」没中，已经按灭啦`);
      } else if (notice.type === 'solved' && notice.playerId !== ui.me.playerId) {
        showToast(`${notice.name} 猜中「${notice.word}」！${notice.points > 0 ? `本轮 +${notice.points} 分` : '已猜中'}`);
      }
    } catch {
      /* 忽略 */
    }
  });

  es.addEventListener('gone', (event) => {
    if (ui.sse !== es) return;
    let message = '这一桌已经散场啦';
    try {
      const data = JSON.parse(event.data);
      message = data.code === 'ROOM_NOT_FOUND' ? '这个房间已经散场啦' : (data.message || message);
    } catch {
      /* 使用默认提示 */
    }
    handleGone(message);
  });

  es.onerror = () => {
    if (ui.sse !== es) return;
    ui.connected = false;
    ui.sseErrors += 1;
    updateConnectionUI();
    if (ui.sseErrors >= 2) startPolling();
  };
}

function updateConnectionUI() {
  $$('[data-conn-dot]').forEach((dot) => {
    dot.classList.toggle('is-on', ui.connected);
    const chip = dot.closest('.room-code-chip');
    if (chip) chip.setAttribute('aria-label', `房间码 ${ui.room?.code || ''}，${ui.connected ? '实时连接正常' : '正在重新连线'}`);
  });
  const bar = $('#reconnect-bar');
  if (bar) bar.hidden = ui.connected;
}

// ------------------------------------------------------------------ 状态应用

function applyState(next, { announce = true } = {}) {
  if (!next) return;
  const prev = ui.room;
  if (
    prev &&
    prev.code === next.code &&
    Number.isFinite(prev.rev) &&
    Number.isFinite(next.rev) &&
    next.rev < prev.rev
  ) {
    return;
  }
  if (announce && prev && prev.code === next.code) announceChanges(prev, next);
  ui.room = next;

  if (ui.modal?.type === 'guess') {
    const viewer = next.viewer;
    if (next.status !== 'playing' || viewer.waiting || viewer.solved || !viewer.isTurn || viewer.guessesRemaining <= 0) {
      ui.modal = null;
      ui.busyGuess = false;
    } else if (ui.modal.selected && viewer.excluded.includes(ui.modal.selected)) {
      ui.modal.selected = null;
    }
  }
  if (ui.modal?.type === 'word') {
    const shown = next.players.find((player) => player.id === ui.modal.playerId);
    if (!shown || !shown.word || shown.word !== ui.modal.word || next.round !== ui.modal.round) {
      ui.modal = null;
    }
  }
  renderRoom();
}

function announceChanges(prev, next) {
  if (!ui.me) return;
  // 这一条放在房主变更提示之前：如果恰逢房主离桌，优先把“你成了房主”弹出来；
  // 最后一次机会的提示在词板/回合区/猜词弹板里都常驻，不会漏掉。
  if (next.status === 'playing' && next.viewer?.lastChance && !prev.viewer?.lastChance) {
    showToast('这是你的最后一次机会了');
  }
  if (next.status === 'lobby' && prev.status === 'lobby' && next.players.length > prev.players.length) {
    const prevIds = new Set(prev.players.map((player) => player.id));
    const joined = next.players.find((player) => !prevIds.has(player.id) && !player.isViewer);
    if (joined) showToast(`${joined.name} 入座啦`);
  }
  if (prev.hostId !== next.hostId && next.hostId) {
    const newHost = next.players.find((player) => player.id === next.hostId);
    if (newHost) {
      if (newHost.isViewer && prev.hostId) showToast('房主走啦，现在由你来做主');
      else if (!newHost.isViewer) showToast(`房主换成了 ${newHost.name}`);
    }
  }
}

// ------------------------------------------------------------------ 房间：顶栏与座位

function roomTopbar(s) {
  return `<header class="room-top">
    ${brandHTML(true)}
    <button type="button" class="room-code-chip" data-action="open-share" aria-label="房间码 ${esc(s.code)}，点击邀请好友">
      <span class="room-code-label">房间</span><strong class="room-code-text">${esc(s.code)}</strong><i class="conn-dot" data-conn-dot aria-hidden="true"></i>
    </button>
    <div class="room-top-actions">
      <button type="button" class="icon-btn" data-action="open-share" aria-label="邀请好友">${ICONS.share}</button>
      <button type="button" class="icon-btn" data-action="ask-leave" aria-label="离开房间">${ICONS.leave}</button>
    </div>
  </header>
  <div class="reconnect-bar" id="reconnect-bar" role="status" ${ui.connected ? 'hidden' : ''}>网络有点飘，正在重新连线…</div>`;
}

function lobbySeatHTML(player) {
  return `<div class="lobby-seat${player.online ? '' : ' is-offline'}">
    <div class="lobby-avatar-wrap">
      ${avatarHTML(player.avatar, 'avatar--lobby')}
      ${player.isHost ? `<span class="seat-badge seat-badge--crown" title="房主" aria-label="房主">${ICONS.crown}</span>` : ''}
      ${player.isViewer ? '<span class="seat-badge seat-badge--you">你</span>' : ''}
    </div>
    <div class="lobby-seat-name">${esc(player.name)}</div>
    <div class="lobby-seat-status"><i class="presence-dot${player.online ? ' is-on' : ''}" aria-hidden="true"></i>${player.online ? '在线' : '离开一会'}</div>
  </div>`;
}

function emptySeatHTML() {
  return `<div class="lobby-seat lobby-seat--empty" aria-hidden="true">
    <div class="empty-circle"><span>+</span></div>
    <div class="empty-label">空位</div>
  </div>`;
}

function lobbyHeadline(count, viewerHost) {
  if (count <= 1) return '先把朋友喊上桌';
  if (count < 4) return viewerHost ? '朋友已就位，开一局？' : '朋友已就位，等房主开局';
  if (count < 8) return '热热闹闹，正好开猜';
  return '八人满座，开猜！';
}

function lobbyContentHTML(s) {
  const viewerHost = s.hostId === s.viewer.id;
  const count = s.players.length;
  const slotCount = count <= 4 ? 4 : 8;
  const emptyCount = Math.max(0, slotCount - count);
  const selectedPackIds = (Array.isArray(s.packIds) ? s.packIds : [s.packId]);
  const selectedPacks = selectedPackIds.map((id) => s.packs.find((pack) => pack.id === id)).filter(Boolean);
  const primaryPack = selectedPacks[0] || s.pack;
  const totalRounds = s.totalRounds || 4;
  const minRounds = s.minRounds || 3;
  const maxRounds = s.maxRounds || 6;
  const canStart = viewerHost && count >= s.minPlayers;

  const seats = [
    ...s.players.map(lobbySeatHTML),
    ...Array.from({ length: emptyCount }, emptySeatHTML),
  ].join('');

  const roundButtons = Array.from({ length: maxRounds - minRounds + 1 }, (_, index) => minRounds + index)
    .map((rounds) => `<button type="button" class="round-option${rounds === totalRounds ? ' is-selected' : ''}" data-action="set-rounds" data-rounds="${rounds}" aria-pressed="${rounds === totalRounds}" ${viewerHost ? '' : 'disabled'}>${rounds} 轮</button>`)
    .join('');

  const packTiles = s.packs.map((pack) => {
    const selected = selectedPackIds.includes(pack.id);
    return `<button type="button" class="pack-tile${selected ? ' is-selected' : ''}" data-action="set-pack" data-pack="${esc(pack.id)}" aria-pressed="${selected}" ${viewerHost ? '' : 'disabled'} style="--pack-soft:${pack.soft};--pack-tone:${pack.tone}">
      ${selected ? '<span class="pack-check" aria-hidden="true">✓</span>' : ''}
      <span class="pack-icon">${esc(pack.icon)}</span>
      <span class="pack-name">${esc(pack.name)}</span>
      <span class="pack-meta">${pack.wordCount} 词</span>
    </button>`;
  }).join('');

  const scoreRule = count >= 3
    ? `${count} 人计分：第 1 个猜中 +${count}，第 2 个 +${count - 1}，依次递减，最后一个 +1；无人猜中 0 分。只剩最后一人时只剩最后一次猜词、不能跳过。`
    : count === 2
      ? '2 人计分：先猜中 +2，第二个猜中 +1；没人猜中 0 分。只剩最后一人时只剩最后一次猜词、不能跳过。'
      : '至少 2 人开局；按人数计分：第 1 个猜中 +人数，之后依次递减 1 分。';

  const headline = lobbyHeadline(count, viewerHost);
  const subtitle = count <= 1
    ? '把房间码或邀请链接发到微信群里，朋友点开链接就能入座。'
    : `已经有 ${count} 位朋友入座，人越多，猜起来越热闹。`;

  return `<main class="lobby">
    <section class="lobby-hero" aria-labelledby="lobby-title">
      <p class="eyebrow eyebrow--room"><span class="eyebrow-tag">${count} 人已入座</span>${viewerHost ? '你是这一桌的房主' : '等房主喊开始'}</p>
      <h1 id="lobby-title">${headline}</h1>
      <p class="lobby-sub">${subtitle}</p>

      <div class="code-poster">
        <div class="code-poster-main">
          <span class="code-poster-label">房间码</span>
          <strong class="code-poster-code">${esc(s.code)}</strong>
        </div>
        <div class="code-poster-actions">
          <button type="button" class="btn btn--ink btn--small" data-action="copy-code">${ICONS.copy}<span>复制房间码</span></button>
          <button type="button" class="btn btn--small" data-action="open-share">${ICONS.link}<span>邀请链接</span></button>
        </div>
      </div>

      <div class="lobby-seats" aria-label="已入座的玩家">${seats}</div>
    </section>

    <section class="pack-section" aria-labelledby="pack-title">
      <div class="section-head">
        <h2 id="pack-title">开桌设置</h2>
        <span>${viewerHost ? '轮数和题库由你定，客人实时看到' : '轮数和题库由房主设置'}</span>
      </div>
      <div class="config-row config-row--rounds">
        <div class="config-label"><strong>玩几轮</strong><span>共 ${totalRounds} 轮 · 累计最高分获胜</span></div>
        <div class="round-options" role="group" aria-label="设置轮数">${roundButtons}</div>
      </div>
      <div class="config-row config-row--packs">
        <div class="config-label"><strong>选题库</strong><span>已选 ${selectedPacks.length} / 最多 ${totalRounds} 个 · 每轮随机抽 1 个</span></div>
        <div class="pack-grid">${packTiles}</div>
      </div>
      <div class="pack-preview">
        <span class="pack-preview-icon" style="--pack-soft:${primaryPack.soft};--pack-tone:${primaryPack.tone}">${esc(primaryPack.icon)}</span>
        <div><strong>${esc(selectedPacks.map((pack) => pack.name).join(' ＋ '))}</strong><span>每轮先随机抽 1 个题库，再从里面随机抽 ${primaryPack.wordCount} 个词；选中的题库都会轮到，不会连续重复同一个。</span></div>
      </div>
      <div class="score-rule"><span class="score-rule-icon" aria-hidden="true">${ICONS.rosette}</span><p>${esc(scoreRule)}</p></div>
    </section>

    <section class="howto" aria-label="怎么玩">
      <div class="howto-step"><span class="howto-num">1</span><p><strong>看朋友的词</strong><span>你的头顶没有词，朋友的全看得见；字太小或被截断时，点一下头上的词就能放大看全。</span></p></div>
      <div class="howto-step"><span class="howto-num">2</span><p><strong>轮到你时开口问</strong><span>“我是动物吗？”只问能答是或不是的问题；问完点“跳过”（只剩你一个人时不能跳过）。</span></p></div>
      <div class="howto-step"><span class="howto-num">3</span><p><strong>把不可能的按灭</strong><span>不用等自己的回合，随时都能按自己的词板；点一下熄灭，再点一下点亮。</span></p></div>
      <div class="howto-step"><span class="howto-num">4</span><p><strong>两次机会猜自己</strong><span>每回合最多猜一次、本轮共两次；只剩最后一个人时只剩最后一次机会。按猜中顺序拿 N、N−1……到 1 分；共 ${totalRounds} 轮，看累计总分。</span></p></div>
    </section>

    <div class="lobby-actions">
      ${viewerHost
        ? `<button type="button" class="btn btn--primary btn--lg lobby-start" data-action="start-game" ${canStart ? '' : 'disabled'}>${canStart ? `开始游戏 ${ICONS.arrow}` : '等朋友进来就能开局'}</button>`
        : `<div class="lobby-wait" role="status"><span class="waiting-dots" aria-hidden="true"><i></i><i></i><i></i></span><span>等房主开始游戏</span></div>`}
      <button type="button" class="btn lobby-share" data-action="open-share">${ICONS.link}<span>邀请好友</span></button>
    </div>
  </main>`;
}

function orderedPlayers(s) {
  const self = s.players.find((player) => player.isViewer);
  return self ? [self, ...s.players.filter((player) => !player.isViewer)] : [...s.players];
}

function gameSeatHTML(player, s) {
  const self = player.isViewer;
  let above = '';
  if (!self) {
    if (player.word) {
      // 系统字号被调大时，头上的词卡可能只显示前几个字；做成按钮，点一下打开大字词卡看全。
      above = `<button type="button" class="head-card" data-action="open-word" data-player-id="${esc(player.id)}" aria-haspopup="dialog" aria-label="${esc(player.name)} 的词：${esc(player.word)}，点一下放大查看" title="点一下看大字">
        <span class="head-card-tape" aria-hidden="true"></span>
        <span class="head-card-text">${esc(player.word)}</span>
      </button>`;
    } else if (player.waiting) {
      above = '<div class="waiting-tag">下局加入</div>';
    }
  }
  const exhausted = !player.waiting && !player.solved && player.guessesRemaining <= 0;
  const classes = ['seat', self ? 'seat--self' : '', player.isTurn ? 'seat--active' : '', player.solved ? 'seat--solved' : '', exhausted ? 'seat--exhausted' : '', player.online ? '' : 'is-offline'].filter(Boolean).join(' ');
  let resultBadge = '';
  if (player.solved) {
    resultBadge = `<span class="seat-badge seat-badge--solved seat-badge--float">${player.roundPoints > 0 ? `+${player.roundPoints}分` : '已中'}</span>`;
  } else if (exhausted) {
    resultBadge = '<span class="seat-badge seat-badge--out seat-badge--float">用完</span>';
  }
  return `<div class="${classes}"${player.online ? '' : ' title="这位朋友暂时离开了"'}>
    ${above}
    <div class="seat-avatar-wrap">
      ${avatarHTML(player.avatar, self ? 'avatar--self' : '')}
      ${player.isHost ? `<span class="seat-badge seat-badge--crown seat-badge--float" title="房主" aria-label="房主">${ICONS.crown}</span>` : ''}
      ${player.isTurn ? `<span class="seat-badge seat-badge--turn seat-badge--float">${self ? '轮到你' : '轮到TA'}</span>` : ''}
      ${self ? '<span class="seat-badge seat-badge--you seat-badge--float">你</span>' : ''}
      ${resultBadge}
    </div>
    <div class="seat-name">${esc(player.name)}${self ? '<span class="sr-only">（你）</span>' : ''}</div>
  </div>`;
}

function scoreboardHTML(s) {
  const ordered = s.players
    .map((player, index) => ({ player, index }))
    .sort((a, b) => (b.player.score - a.player.score)
      || (b.player.roundPoints - a.player.roundPoints)
      || (a.index - b.index))
    .map((item) => item.player);
  const rows = ordered.map((player, index) => {
    const leader = index === 0 && player.score > 0;
    const delta = s.status === 'playing' && player.roundPoints > 0
      ? `<em class="score-delta">+${player.roundPoints}</em>`
      : '';
    return `<li class="score-row${leader ? ' score-row--leader' : ''}${player.isViewer ? ' score-row--self' : ''}">
      <span class="score-rank">${index + 1}</span>
      ${avatarHTML(player.avatar, 'avatar--score')}
      <span class="score-name">${esc(player.name)}${player.isViewer ? '<span class="score-you">你</span>' : ''}</span>
      <span class="score-points">${player.score}<small>分</small>${delta}</span>
    </li>`;
  }).join('');
  return `<aside class="scoreboard" aria-label="实时积分榜">
    <div class="scoreboard-head">
      <h2>积分榜</h2>
      <span class="scoreboard-round">${s.gameOver ? '最终结果' : `第 ${s.round} / ${s.totalRounds} 轮`}</span>
    </div>
    <ol class="score-list">${rows}</ol>
  </aside>`;
}

function resultHTML(s) {
  const viewerHost = s.hostId === s.viewer.id;
  const gameOver = Boolean(s.gameOver);
  const rankings = Array.isArray(s.rankings) ? s.rankings : [];
  const finalOrder = [...s.players].sort((a, b) => (b.score - a.score) || (b.roundPoints - a.roundPoints));
  const topScore = finalOrder[0]?.score ?? 0;
  const leaders = topScore > 0 ? finalOrder.filter((player) => player.score === topScore) : [];
  let kicker;
  let heading;
  if (gameOver) {
    kicker = `全部 ${s.totalRounds} 轮 · 最终排名`;
    if (topScore <= 0) heading = `全部 ${s.totalRounds} 轮结束，没人得分`;
    else if (leaders.length > 1) heading = `并列第一：${leaders.map((player) => player.name).join('、')}`;
    else heading = `冠军：${leaders[0].name}！`;
  } else {
    kicker = `第 ${s.round} / ${s.totalRounds} 轮 · 本轮结算`;
    heading = rankings.length > 0
      ? `${rankings[0].name} 先猜中，+${rankings[0].points} 分！`
      : '这一轮没人猜中';
  }
  let detailLine;
  if (gameOver) {
    detailLine = finalOrder.map((player, index) => `${index + 1}. ${player.name} ${player.score} 分`).join(' · ');
  } else {
    const scored = rankings.filter((item) => item.points > 0);
    detailLine = scored.length > 0
      ? `本轮得分：${scored.map((item) => `${item.name} +${item.points}`).join(' · ')}`
      : '这一轮没人猜中，本轮没有得分。';
  }
  const ownAnswerLine = s.viewer.word
    ? `你的词是 <strong>「${esc(s.viewer.word)}」</strong>`
    : (gameOver ? '你中途入座，下一局再一起玩。' : '你这一轮刚入座，下一轮就轮到你猜啦。');
  let actions;
  if (viewerHost) {
    actions = `<div class="result-actions">
      <button type="button" class="btn btn--primary btn--small" data-action="next-round">${gameOver ? '再来一局' : '下一轮'} ${ICONS.arrow}</button>
      <button type="button" class="btn btn--small" data-action="to-lobby">换词库</button>
    </div>`;
  } else {
    actions = `<div class="result-wait">${gameOver ? '等房主再来一局' : '等房主开下一轮'}</div>`;
  }
  return `<section class="result-card${gameOver ? ' result-card--final' : ''}" aria-label="${gameOver ? '本局结果' : '本轮结果'}">
    <div class="result-rosette" aria-hidden="true">${ICONS.rosette}</div>
    <div class="result-copy">
      <p class="result-kicker">${esc(kicker)}</p>
      <h2>${esc(heading)}</h2>
      <p class="result-answer">${ownAnswerLine}</p>
      <p class="result-detail">${esc(detailLine)}</p>
    </div>
    ${actions}
  </section>`;
}

function boardHTML(s) {
  const excluded = new Set(s.viewer.excluded);
  const activeStatus = s.status === 'playing';
  // 划词和猜词分开判断：本轮还在猜的人随时都能划自己的词板；
  // 猜仍然只属于当前回合玩家。
  const canToggle = activeStatus && !s.viewer.waiting && !s.viewer.solved && s.viewer.guessesRemaining > 0;
  const canGuess = canToggle && s.viewer.isTurn;
  const boardLocked = !canToggle;
  const lastChance = Boolean(s.viewer.lastChance);
  const remaining = s.words.filter((word) => !excluded.has(word)).length;
  let hint;
  if (!activeStatus) {
    hint = s.gameOver ? '本局结束啦，等房主再来一局' : '这一轮结束啦，等下一轮再继续按';
  } else if (s.viewer.waiting) {
    hint = '下一轮开始后就能按灭词板';
  } else if (s.viewer.solved) {
    hint = s.viewer.roundPoints > 0 ? `你已猜中，本轮 +${s.viewer.roundPoints} 分，等其他人继续` : '你已猜中，等其他人继续';
  } else if (lastChance) {
    hint = '这是你的最后一次机会了：问完只能猜一次';
  } else if (s.viewer.guessesRemaining <= 0) {
    hint = '你本轮的猜词机会用完了，只能看别人猜、回答提问';
  } else if (!s.viewer.isTurn) {
    hint = '词板随时可以划，等轮到你就能猜';
  } else {
    hint = `问完点「跳过」；本轮还能猜 ${s.viewer.guessesRemaining} 次`;
  }
  let guessLabel = '我猜到了';
  if (!activeStatus) guessLabel = s.gameOver ? '本局已结束' : '本轮已结束';
  else if (s.viewer.waiting) guessLabel = '下一轮加入';
  else if (s.viewer.solved) guessLabel = '已猜中';
  else if (s.viewer.guessesRemaining <= 0) guessLabel = '机会用完了';
  else if (lastChance) guessLabel = '最后一次猜词';
  else if (!s.viewer.isTurn) guessLabel = '还没轮到你';

  const tiles = s.words.map((word) => {
    const off = excluded.has(word);
    const length = [...word].length;
    const textClass = length >= 5 ? 'tile-text tile-text--xlong' : length === 4 ? 'tile-text tile-text--long' : 'tile-text';
    return `<button type="button" class="word-tile${off ? ' is-off' : ''}" data-action="toggle-word" data-word="${esc(word)}" aria-pressed="${off}" aria-label="${esc(word)}，${off ? '已排除，点击点亮' : '亮着，点击排除'}" ${boardLocked ? 'disabled' : ''}>
      <span class="tile-light" aria-hidden="true"></span>
      <span class="${textClass}">${esc(word)}</span>
      <span class="tile-x" aria-hidden="true">×</span>
    </button>`;
  }).join('');

  return `<section class="board${boardLocked ? ' board--inactive' : ''}" aria-labelledby="board-title">
    <div class="board-head">
      <div class="board-copy">
        <div class="board-title-row"><h2 id="board-title">排除词板</h2><span class="board-count">亮着 ${remaining}/${s.words.length}</span></div>
        <p class="board-hint${lastChance ? ' board-hint--last-chance' : ''}">${hint}</p>
      </div>
      <button type="button" class="btn btn--guess guess-btn" data-action="open-guess" ${canGuess ? '' : 'disabled'}>${ICONS.spark}<span>${guessLabel}</span></button>
    </div>
    <div class="word-grid" role="group" aria-label="排除词板，点击可切换排除状态">${tiles}</div>
  </section>`;
}

function gameContentHTML(s) {
  const players = orderedPlayers(s);
  const count = players.length;
  const pack = s.pack;
  const viewer = s.viewer;
  const current = s.players.find((player) => player.id === s.turnPlayerId);
  let metaHint;
  if (s.status !== 'playing') metaHint = s.gameOver ? '本局结束' : '本轮结束';
  else if (viewer.waiting) metaHint = '下一轮加入';
  else if (viewer.isTurn && viewer.lastChance) metaHint = '最后一次机会';
  else if (viewer.isTurn) metaHint = '轮到你';
  else if (current) metaHint = `轮到 ${current.name}`;
  else metaHint = '等待回合';
  const skipButton = s.status === 'playing' && viewer.isTurn && !viewer.lastChance
    ? '<button type="button" class="skip-btn" data-action="skip-turn" aria-label="跳过自己的回合"><span>跳过</span><span class="skip-arrow" aria-hidden="true">›</span></button>'
    : '';

  return `<main class="game">
    <div class="game-layout">
      ${scoreboardHTML(s)}
      <div class="game-main">
        <section class="table-zone${count >= 5 ? ' table-zone--dense' : ''}" aria-label="牌桌">
          <div class="table-meta">
            <div class="round-pill"><span class="round-icon" aria-hidden="true">${esc(pack.icon)}</span><span>第 ${s.round}/${s.totalRounds} 轮</span><i aria-hidden="true"></i><span>${esc(pack.name)}</span></div>
            <div class="turn-area">
              <div class="round-hint${s.status === 'playing' && viewer.isTurn ? ' round-hint--active' : ''}">${esc(metaHint)}</div>
              ${skipButton}
            </div>
          </div>
          <div class="seats" data-count="${count}" style="--seat-count:${count}">${players.map((player) => gameSeatHTML(player, s)).join('')}</div>
        </section>
        ${s.status === 'finished' ? resultHTML(s) : ''}
        ${s.status === 'playing' && s.viewer.waiting ? '<div class="waiting-banner" role="status"><strong>你先在边上歇一会</strong><span>这一轮已经开始啦，下一轮就能一起猜。</span></div>' : ''}
        ${boardHTML(s)}
      </div>
    </div>
  </main>`;
}

function renderRoom() {
  if (!ui.room || !ui.me) {
    renderHome();
    return;
  }
  document.body.dataset.view = 'room';
  const s = ui.room;
  $('#app').innerHTML = `<div class="room">
    <div class="room-bg" aria-hidden="true"><span class="room-blob room-blob--one"></span><span class="room-blob room-blob--two"></span><span class="room-dots"></span></div>
    ${roomTopbar(s)}
    ${s.status === 'lobby' ? lobbyContentHTML(s) : gameContentHTML(s)}
  </div>`;
  renderOverlay();
  updateConnectionUI();
}

// ------------------------------------------------------------------ 弹层

function guessModalHTML(s) {
  const excluded = new Set(s.viewer.excluded);
  const candidates = s.words.filter((word) => !excluded.has(word));
  const selected = ui.modal?.selected && candidates.includes(ui.modal.selected) ? ui.modal.selected : null;
  ui.modal.selected = selected;
  const remainingChances = s.viewer.guessesRemaining;
  const lastChance = Boolean(s.viewer.lastChance);
  const chanceTitle = lastChance
    ? '这是你的最后一次机会了'
    : remainingChances >= 2 ? '还有两次机会' : '最后一次机会啦';
  const chanceNote = lastChance ? '只能猜这一次，猜错本轮结束' : '每回合只能猜一次';
  const chanceClass = lastChance || remainingChances <= 1 ? ' chance-banner--last' : '';
  const subText = lastChance
    ? '只剩你还有猜词机会，这一猜不管对错本轮都会结束。只从还亮着的词里选一个，猜错的那张会自动按灭。'
    : `你本轮还剩 ${remainingChances} 次猜词机会；只从还亮着的词里选一个，猜错的那张会自动按灭，并轮到下一位。`;
  const chips = candidates.map((word, index) => {
    const isSelected = word === selected;
    return `<button type="button" class="guess-chip${isSelected ? ' is-selected' : ''}" data-action="select-guess" data-index="${index}" aria-pressed="${isSelected}">${esc(word)}</button>`;
  }).join('');

  return `<div class="overlay-backdrop" data-action="close-modal" aria-hidden="true"></div>
    <section class="sheet guess-sheet" role="dialog" aria-modal="true" aria-labelledby="sheet-title" tabindex="-1">
      <div class="sheet-grab" aria-hidden="true"></div>
      <header class="sheet-head">
        <div><p class="sheet-kicker">锁定答案</p><h2 id="sheet-title">你觉得自己是什么？</h2></div>
        <button type="button" class="icon-btn" data-action="close-modal" aria-label="关闭">${ICONS.close}</button>
      </header>
      <div class="chance-banner${chanceClass}" role="status">
        <strong class="chance-banner-title">${chanceTitle}</strong>
        <span class="chance-banner-note">${chanceNote}</span>
      </div>
      <p class="sheet-sub">${subText}</p>
      ${candidates.length
        ? `<div class="guess-grid" role="group" aria-label="还亮着的词">${chips}</div>`
        : '<div class="empty-note">词板上的牌全被你按灭了。先点亮几张，再回来猜吧。</div>'}
      <div class="sheet-foot">
        <button type="button" class="btn btn--primary btn--wide" data-action="confirm-guess" ${!selected || ui.busyGuess ? 'disabled' : ''}>${selected ? `就是「${esc(selected)}」` : '先选一个词吧'}</button>
        <button type="button" class="btn btn--quiet btn--wide" data-action="close-modal">再想想</button>
      </div>
    </section>`;
}

function wordModalHTML(s) {
  const player = s.players.find((item) => item.id === ui.modal?.playerId);
  if (!player || !player.word) return '';
  return `<div class="overlay-backdrop" data-action="close-modal" aria-hidden="true"></div>
    <section class="sheet word-sheet" role="dialog" aria-modal="true" aria-labelledby="sheet-title" tabindex="-1">
      <div class="sheet-grab" aria-hidden="true"></div>
      <header class="sheet-head">
        <div><p class="sheet-kicker">${esc(player.name)} 头上的词</p><h2 id="sheet-title">看清楚啦</h2></div>
        <button type="button" class="icon-btn" data-action="close-modal" aria-label="关闭">${ICONS.close}</button>
      </header>
      <div class="word-zoom">
        <span class="word-zoom-text">${esc(player.word)}</span>
      </div>
      <p class="sheet-sub">字太小、没显示全都不怕：点任意人头上的词，随时都能放大看全。</p>
      <div class="sheet-foot">
        <button type="button" class="btn btn--primary btn--wide" data-action="close-modal">知道了</button>
      </div>
    </section>`;
}

function shareModalHTML(s) {
  const link = inviteLink(s.code);
  const local = isLocalInviteUrl(link);
  const canSystemShare = typeof navigator.share === 'function';
  return `<div class="overlay-backdrop" data-action="close-modal" aria-hidden="true"></div>
    <section class="sheet share-sheet" role="dialog" aria-modal="true" aria-labelledby="sheet-title" tabindex="-1">
      <div class="sheet-grab" aria-hidden="true"></div>
      <header class="sheet-head">
        <div><p class="sheet-kicker">邀请好友</p><h2 id="sheet-title">把大家都喊上桌</h2></div>
        <button type="button" class="icon-btn" data-action="close-modal" aria-label="关闭">${ICONS.close}</button>
      </header>
      <p class="sheet-sub">把房间码或邀请链接发到微信里，好友点开就能入座。同一桌最多 ${s.maxPlayers} 人，现在有 ${s.players.length} 位。</p>

      <div class="share-code">
        <div><span>房间码</span><strong>${esc(s.code)}</strong></div>
        <button type="button" class="btn btn--ink btn--small" data-action="copy-code">${ICONS.copy}<span>复制</span></button>
      </div>

      <label class="field-label" for="share-link">邀请链接</label>
      <div class="copy-field">
        <input id="share-link" class="text-input" type="text" readonly value="${esc(link)}" aria-label="邀请链接">
        <button type="button" class="btn btn--primary btn--small" data-action="copy-link">${ICONS.copy}<span>复制链接</span></button>
      </div>
      ${local ? '<p class="local-warning">你正在本机地址上预览。把链接发给异地好友前，需要先部署到公网 HTTPS 域名。</p>' : ''}
      <div class="share-foot">
        ${canSystemShare ? `<button type="button" class="btn btn--wide" data-action="system-share">${ICONS.share}<span>用系统分享</span></button>` : ''}
      </div>
    </section>`;
}

function leaveModalHTML() {
  return `<div class="overlay-backdrop" data-action="close-modal" aria-hidden="true"></div>
    <section class="sheet leave-sheet" role="dialog" aria-modal="true" aria-labelledby="sheet-title" tabindex="-1">
      <div class="sheet-grab" aria-hidden="true"></div>
      <header class="sheet-head">
        <div><p class="sheet-kicker">要离桌了吗</p><h2 id="sheet-title">先走一步？</h2></div>
        <button type="button" class="icon-btn" data-action="close-modal" aria-label="关闭">${ICONS.close}</button>
      </header>
      <p class="sheet-sub">你的座位会被收起来，其他朋友还可以继续玩。如果只是刷新页面，不用点这里，座位会帮你留着。</p>
      <div class="sheet-foot sheet-foot--row">
        <button type="button" class="btn btn--quiet btn--wide" data-action="close-modal">再玩一会</button>
        <button type="button" class="btn btn--primary btn--wide" data-action="confirm-leave" ${ui.leaving ? 'disabled' : ''}>${ui.leaving ? '正在离桌…' : '确认离开'}</button>
      </div>
    </section>`;
}

function renderOverlay() {
  const overlay = $('#overlay');
  if (!overlay) return;
  if (!ui.modal || !ui.room) {
    overlay.innerHTML = '';
    document.body.classList.remove('modal-open');
    return;
  }
  let html = '';
  if (ui.modal.type === 'guess') html = guessModalHTML(ui.room);
  else if (ui.modal.type === 'word') html = wordModalHTML(ui.room);
  else if (ui.modal.type === 'share') html = shareModalHTML(ui.room);
  else if (ui.modal.type === 'leave') html = leaveModalHTML();
  if (!html) {
    ui.modal = null;
    overlay.innerHTML = '';
    document.body.classList.remove('modal-open');
    return;
  }
  overlay.innerHTML = `<div class="overlay">${html}</div>`;
  document.body.classList.add('modal-open');
  const sheet = $('.sheet', overlay);
  if (ui.modal.autoFocus && sheet) {
    ui.modal.autoFocus = false;
    sheet.focus({ preventScroll: true });
  }
}

function openModal(modal) {
  ui.modal = { ...modal, autoFocus: true };
  renderOverlay();
}

function closeModal() {
  if (ui.busyGuess) return;
  ui.modal = null;
  renderOverlay();
}

// ------------------------------------------------------------------ 房间动作

async function roomAction(payload, { scrollTop = false } = {}) {
  if (!ui.me || ui.roomActionLock) return null;
  ui.roomActionLock = true;
  try {
    const data = await api(`${API_ROOT}/rooms/${encodeURIComponent(ui.me.roomCode)}/action`, {
      method: 'POST',
      body: { playerId: ui.me.playerId, ...payload },
    });
    if (data.state) applyState(data.state, { announce: false });
    if (scrollTop) window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
    return data;
  } catch (error) {
    if (error.status === 404) {
      handleGone(error.code === 'ROOM_NOT_FOUND' ? '这个房间已经散场啦' : (error.message || '这个座位已经不在了'));
    } else {
      showToast(friendlyError(error));
    }
    return null;
  } finally {
    ui.roomActionLock = false;
  }
}

async function toggleWord(word) {
  if (!ui.me || !ui.room || ui.room.status !== 'playing' || ui.room.viewer.waiting || ui.room.viewer.solved || ui.room.viewer.guessesRemaining <= 0) return;
  try {
    const data = await api(`${API_ROOT}/rooms/${encodeURIComponent(ui.me.roomCode)}/action`, {
      method: 'POST',
      body: { playerId: ui.me.playerId, type: 'toggle', word },
    });
    if (data.state) applyState(data.state, { announce: false });
  } catch (error) {
    if (error.status === 404) handleGone(error.message || '这个座位已经不在了');
    else showToast(friendlyError(error));
  }
}

async function confirmGuess() {
  if (!ui.me || ui.busyGuess || !ui.modal || ui.modal.type !== 'guess') return;
  const word = ui.modal.selected;
  if (!word) return;
  ui.busyGuess = true;
  renderOverlay();
  try {
    const data = await api(`${API_ROOT}/rooms/${encodeURIComponent(ui.me.roomCode)}/action`, {
      method: 'POST',
      body: { playerId: ui.me.playerId, type: 'guess', word },
    });
    ui.busyGuess = false;
    ui.modal = null;
    applyState(data.state, { announce: false });
    if (data.correct) {
      showToast(`猜中啦！答案就是「${word}」${data.points > 0 ? `，本轮 +${data.points} 分` : ''}`);
    } else {
      const left = data.state.viewer.guessesRemaining;
      if (data.state.status !== 'playing') {
        const anySolved = (data.state.rankings?.length || 0) > 0;
        showToast(`不是「${word}」，本轮结束${anySolved ? '' : '，没人猜中'}`);
      } else if (left <= 0) {
        showToast(`不是「${word}」，两次机会用完了，只能看别人猜、回答提问啦`);
      } else {
        showToast(`不是「${word}」，已按灭，你的本轮机会还剩 ${left} 次`);
      }
    }
  } catch (error) {
    ui.busyGuess = false;
    if (error.status === 404) {
      handleGone(error.message || '这个座位已经不在了');
    } else {
      showToast(friendlyError(error));
      if (error.code === 'NOT_YOUR_TURN' || error.code === 'NO_GUESSES_LEFT' || error.code === 'ROUND_NOT_PLAYING') {
        ui.modal = null;
        renderOverlay();
      } else {
        renderOverlay();
      }
    }
  }
}

function handlePackSelect(packId) {
  const s = ui.room;
  if (!s || s.status !== 'lobby' || s.hostId !== s.viewer.id) return;
  const current = Array.isArray(s.packIds) ? s.packIds : [s.packId];
  if (current.includes(packId)) {
    if (current.length <= 1) {
      showToast('至少要保留一个题库');
      return;
    }
    roomAction({ type: 'setPacks', packIds: current.filter((id) => id !== packId) });
    return;
  }
  if (current.length >= s.totalRounds) {
    showToast(`现在是 ${s.totalRounds} 轮，最多选 ${s.totalRounds} 个题库`);
    return;
  }
  roomAction({ type: 'setPacks', packIds: [...current, packId] });
}

function handleRoundsSelect(rounds) {
  const s = ui.room;
  if (!s || s.status !== 'lobby' || s.hostId !== s.viewer.id) return;
  const next = Number(rounds);
  if (!Number.isInteger(next) || next === s.totalRounds) return;
  const selectedCount = Array.isArray(s.packIds) ? s.packIds.length : 1;
  if (selectedCount > next) {
    showToast(`已经选了 ${selectedCount} 个题库，先把题库减到 ${next} 个以内再改轮数`);
    return;
  }
  roomAction({ type: 'setRounds', rounds: next });
}

async function skipTurn() {
  const s = ui.room;
  if (!s || s.status !== 'playing' || !s.viewer.isTurn || ui.roomActionLock) return;
  const result = await roomAction({ type: 'skip' });
  const next = result?.state;
  if (!next || next.status !== 'playing') return;
  const nextPlayer = next.players.find((player) => player.id === next.turnPlayerId);
  showToast(nextPlayer ? `已跳过，轮到 ${nextPlayer.name} 了` : '已跳过');
}

// ------------------------------------------------------------------ 点击 / 键盘 / 文件事件

document.addEventListener('click', async (event) => {
  const target = event.target.closest?.('[data-action]');
  if (target) {
    const action = target.dataset.action;
    if (action === 'close-modal') {
      closeModal();
      return;
    }
    if (action === 'home-tab') {
      switchHomeTab(target.dataset.tab);
      return;
    }
    if (action === 'cycle-avatar') {
      cycleAvatar();
      return;
    }
    if (action === 'set-pack') {
      handlePackSelect(target.dataset.pack);
      return;
    }
    if (action === 'set-rounds') {
      handleRoundsSelect(target.dataset.rounds);
      return;
    }
    if (action === 'start-game') {
      if (target.disabled) return;
      const result = await roomAction({ type: 'start' }, { scrollTop: true });
      if (result?.state) showToast('开始啦！看朋友的词，猜自己的');
      return;
    }
    if (action === 'toggle-word') {
      toggleWord(target.dataset.word);
      return;
    }
    if (action === 'skip-turn') {
      if (target.disabled) return;
      skipTurn();
      return;
    }
    if (action === 'open-guess') {
      if (!ui.room || ui.room.status !== 'playing' || ui.room.viewer.waiting || !ui.room.viewer.isTurn || ui.room.viewer.guessesRemaining <= 0) return;
      openModal({ type: 'guess', selected: null });
      return;
    }
    if (action === 'open-word') {
      const s = ui.room;
      const player = s?.players.find((item) => item.id === target.dataset.playerId && !item.isViewer && item.word);
      if (!player) return;
      openModal({ type: 'word', playerId: player.id, word: player.word, round: s.round });
      return;
    }
    if (action === 'select-guess') {
      if (!ui.modal || ui.modal.type !== 'guess') return;
      const excluded = new Set(ui.room.viewer.excluded);
      const candidates = ui.room.words.filter((word) => !excluded.has(word));
      const index = Number(target.dataset.index);
      const word = candidates[index] || null;
      ui.modal.selected = word;
      renderOverlay();
      const selectedChip = $(`.guess-chip[data-index="${index}"]`, $('#overlay'));
      selectedChip?.focus({ preventScroll: true });
      return;
    }
    if (action === 'confirm-guess') {
      confirmGuess();
      return;
    }
    if (action === 'open-share') {
      openModal({ type: 'share' });
      return;
    }
    if (action === 'ask-leave') {
      openModal({ type: 'leave' });
      return;
    }
    if (action === 'confirm-leave') {
      if (ui.leaving) return;
      ui.leaving = true;
      renderOverlay();
      await doLeave();
      return;
    }
    if (action === 'copy-code') {
      const ok = await copyText(ui.room?.code || '');
      showToast(ok ? '房间码已复制' : '复制没有成功，长按房间码手动复制吧');
      return;
    }
    if (action === 'copy-link') {
      if (!ui.room) return;
      const ok = await copyText(inviteLink(ui.room.code));
      showToast(ok ? '邀请链接已复制' : '复制没有成功，长按链接手动复制吧');
      return;
    }
    if (action === 'system-share') {
      if (!ui.room || typeof navigator.share !== 'function') return;
      try {
        await navigator.share({
          title: '贴贴猜词',
          text: `来和我一起玩贴贴猜词，房间码 ${ui.room.code}`,
          url: inviteLink(ui.room.code),
        });
      } catch (error) {
        if (error?.name !== 'AbortError') showToast('系统分享没有成功，试试复制链接吧');
      }
      return;
    }
    if (action === 'next-round') {
      const newGame = Boolean(ui.room?.gameOver);
      const result = await roomAction({ type: 'start' }, { scrollTop: true });
      if (result?.state) showToast(newGame ? '新的一局开始，分数重新计算' : '新一轮开始，继续猜吧');
      return;
    }
    if (action === 'to-lobby') {
      await roomAction({ type: 'toLobby' }, { scrollTop: true });
      return;
    }
  }

  const shareInput = event.target;
  if (shareInput instanceof HTMLInputElement && shareInput.id === 'share-link') {
    shareInput.select();
  }
});

document.addEventListener('submit', (event) => {
  if (event.target.id === 'entry-form') {
    submitHome(event);
  }
});

document.addEventListener('input', (event) => {
  const target = event.target;
  if (!(target instanceof HTMLInputElement)) return;
  if (target.id === 'name-input') {
    ui.home.name = target.value;
    if (ui.home.error) {
      ui.home.error = '';
      const error = $('.form-error');
      if (error) error.hidden = true;
    }
  } else if (target.id === 'code-input') {
    const next = normalizeCode(target.value).replace(/[^A-Z0-9]/g, '').slice(0, ROOM_CODE_LENGTH);
    if (target.value !== next) target.value = next;
    ui.home.code = next;
    if (ui.home.error) {
      ui.home.error = '';
      const error = $('.form-error');
      if (error) error.hidden = true;
    }
  }
});

document.addEventListener('change', (event) => {
  const target = event.target;
  if (target instanceof HTMLInputElement && target.id === 'avatar-file') {
    const file = target.files?.[0];
    target.value = '';
    handleAvatarFile(file);
  }
});

document.addEventListener('keydown', (event) => {
  if (!ui.modal) return;
  if (event.key === 'Escape') {
    event.preventDefault();
    closeModal();
    return;
  }
  if (event.key !== 'Tab') return;
  const sheet = $('#overlay .sheet');
  if (!sheet) return;
  const focusable = $$('button:not([disabled]), a[href], input:not([disabled]), [tabindex]:not([tabindex="-1"])', sheet)
    .filter((element) => element.offsetParent !== null);
  if (focusable.length === 0) {
    event.preventDefault();
    sheet.focus();
    return;
  }
  const first = focusable[0];
  const last = focusable[focusable.length - 1];
  const active = document.activeElement;
  if (event.shiftKey) {
    if (active === first || active === sheet) {
      event.preventDefault();
      last.focus();
    }
  } else if (active === last) {
    event.preventDefault();
    first.focus();
  }
});

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && ui.me) {
    if (!ui.connected) pollState();
    else if (ui.pollTimer) pollState();
  }
});

window.addEventListener('pagehide', () => {
  // 不主动离桌：刷新页面时座位和已按灭的牌都需要保留，服务端会在 SSE 断开后标成离线。
});

// ------------------------------------------------------------------ 初始化

async function boot() {
  const params = new URL(window.location.href).searchParams;
  let inviteCode = normalizeCode(params.get('room') || '');
  if (!/^[A-Z0-9]{4}$/.test(inviteCode)) inviteCode = '';
  const ticket = params.get('wechat_ticket');
  const wechatError = params.get('wechat_error') === '1';
  let notice = '';

  const savedProfile = readStorage(STORAGE_KEYS.profile);
  if (savedProfile && typeof savedProfile === 'object') {
    const name = cleanName(savedProfile.name).slice(0, 12);
    ui.profile = {
      name,
      avatar: typeof savedProfile.avatar === 'string' ? savedProfile.avatar : 'preset:panda',
    };
  }
  if (!presetIdFromAvatar(ui.profile.avatar) && !/^data:image\/(?:jpeg|png|webp);base64,/.test(ui.profile.avatar)) {
    ui.profile.avatar = 'preset:panda';
  }
  ui.home.name = ui.profile.name;
  ui.home.avatar = ui.profile.avatar;
  ui.home.code = inviteCode;
  ui.home.invite = Boolean(inviteCode);
  ui.home.tab = inviteCode ? 'join' : 'create';

  const configPromise = api(`${API_ROOT}/config`).catch(() => null);

  if (ticket) {
    try {
      const data = await api(`${API_ROOT}/wechat/profile`, {
        method: 'POST',
        body: { ticket },
      });
      if (data?.profile?.name) {
        ui.profile = { name: cleanName(data.profile.name).slice(0, 12), avatar: data.profile.avatar || 'preset:panda' };
        ui.home.name = ui.profile.name;
        ui.home.avatar = ui.profile.avatar;
        writeStorage(STORAGE_KEYS.profile, ui.profile);
        notice = '微信头像和昵称已经填好啦';
      }
    } catch {
      notice = '微信授权已过期，再点一次微信授权吧';
    }
  } else if (wechatError) {
    notice = '微信授权没有完成，可以用相册头像和昵称入座';
  }

  // 清理一次性授权参数，同时保留邀请房间码。
  const clean = new URL(window.location.href);
  clean.searchParams.delete('wechat_ticket');
  clean.searchParams.delete('wechat_error');
  history.replaceState(null, '', clean.pathname + clean.search);

  const config = await configPromise;
  if (config && typeof config === 'object') {
    ui.config = {
      wechatOAuth: Boolean(config.wechatOAuth),
      publicUrl: typeof config.publicUrl === 'string' && config.publicUrl ? config.publicUrl : null,
    };
  }

  if (inviteCode) {
    const handled = await handleInviteBoot(inviteCode);
    if (handled) {
      if (notice) showToast(notice);
      return;
    }
  }

  ui.home.tab = inviteCode ? 'join' : 'create';
  renderHome();
  if (notice) showToast(notice);
}

async function handleInviteBoot(code) {
  const clientId = ensureClientId();
  const session = readStorage(STORAGE_KEYS.session);
  if (session && session.roomCode === code && session.playerId) {
    try {
      const data = await api(`${API_ROOT}/rooms/${encodeURIComponent(code)}/join`, {
        method: 'POST',
        body: { playerId: session.playerId, clientId },
      });
      enterRoom(data);
      return true;
    } catch (error) {
      if (error.code === 'PLAYER_NOT_FOUND') {
        clearSession(code);
        // 座位没了，用保存的昵称/头像重新入座。
      } else {
        ui.home.tab = 'join';
        ui.home.code = code;
        ui.home.invite = true;
        ui.home.error = friendlyError(error);
        ui.home.busy = false;
        renderHome();
        return true;
      }
    }
  }

  if (ui.profile.name) {
    try {
      const data = await api(`${API_ROOT}/rooms/${encodeURIComponent(code)}/join`, {
        method: 'POST',
        body: { name: ui.profile.name, avatar: ui.profile.avatar, clientId },
      });
      enterRoom(data);
      return true;
    } catch (error) {
      ui.home.tab = 'join';
      ui.home.code = code;
      ui.home.invite = true;
      ui.home.name = ui.profile.name;
      ui.home.avatar = ui.profile.avatar;
      ui.home.error = friendlyError(error);
      ui.home.busy = false;
      renderHome();
      return true;
    }
  }

  return false;
}

boot().catch((error) => {
  console.error(error);
  ui.home.tab = 'create';
  renderHome();
  showToast('页面没有完全加载好，刷新一下再试试');
});
