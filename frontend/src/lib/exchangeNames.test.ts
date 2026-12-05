import { describe, expect, it } from 'vitest';
import { fmtEx, fmtExFormer, fmtExWithFormer, getExchangeDomain, getFaviconUrl, getLightningServiceInfo } from './exchangeNames';

describe('사명이 바뀐 거래소 (코빗 → 디지털엑스)', () => {
  it('표시명은 새 이름을 쓴다', () => {
    expect(fmtEx('korbit')).toBe('디지털엑스');
  });

  it('거래소 id 는 그대로 korbit 을 쓴다', () => {
    // 백엔드 응답·DB·경로 계산이 모두 이 id 를 기준으로 하므로 id 를 바꾸면 연결이 끊긴다.
    expect(fmtEx('KORBIT')).toBe('디지털엑스');
    expect(getExchangeDomain('korbit')).toBe('digitalx.miraeasset.com');
  });

  it('예전 이름을 남겨 검색과 상세 표기에 쓴다', () => {
    expect(fmtExFormer('korbit')).toBe('코빗');
    expect(fmtExWithFormer('korbit')).toBe('디지털엑스 (구 코빗)');
  });

  it('파비콘도 새 도메인에서 가져온다', () => {
    expect(getFaviconUrl('korbit', 24)).toContain('digitalx.miraeasset.com');
  });
});

describe('사명이 바뀐 적 없는 거래소', () => {
  it('예전 이름이 없다', () => {
    for (const id of ['upbit', 'bithumb', 'coinone', 'gopax', 'binance']) {
      expect(fmtExFormer(id)).toBeNull();
    }
  });

  it('새 이름만 표시한다', () => {
    expect(fmtExWithFormer('upbit')).toBe('업비트');
  });

  it('모르는 id 는 그대로 돌려준다', () => {
    expect(fmtEx('unknown-exchange')).toBe('unknown-exchange');
    expect(fmtExFormer('unknown-exchange')).toBeNull();
  });
});

describe('2026-12-06 웹 검증 반영', () => {
  it('Gate 파비콘은 gate.com 도메인을 쓴다', () => {
    expect(getExchangeDomain('gate')).toBe('gate.com');
    expect(getFaviconUrl('gate', 24)).toContain('domain=gate.com');
  });

  it('Wallet of Satoshi 설명은 호주산 표기 없이 관리형·자기보관과 고정 처리 수수료를 밝힌다', () => {
    const info = getLightningServiceInfo('walletofsatoshi');
    expect(info?.description).not.toContain('호주');
    expect(info?.description).toContain('관리형·자기보관');
    expect(info?.description).toContain('고정 처리 수수료');
  });

  it('Oksusu 설명은 출시 전 비공개 베타 지갑과 온체인 출금 0.49% 를 밝힌다', () => {
    const info = getLightningServiceInfo('oksusu');
    expect(info?.description).toContain('출시 전 비공개 베타');
    expect(info?.description).toContain('0.49%');
  });
});
