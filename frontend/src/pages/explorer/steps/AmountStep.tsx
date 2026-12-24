// 금액 입력 단계. 첫 화면 TOP 5 카드 아래 '추천 경로'·'내 경로 찾기' 버튼을 누르면 이 화면으로 온다.
// 메뉴의 '수수료 계산기'(/calculator)도 이 화면에서 시작하므로, 맨 위에서 방향(살 때/팔 때)을 바꿀 수 있다.
// 방향을 바꾸면 setMode 가 받아 둔 경로와 선택을 비운다. 금액 입력값은 방향마다 따로 있어 그대로 남는다.
import { motion } from 'motion/react';
import { CircleNotch, MagnifyingGlass, Warning } from '@phosphor-icons/react';
import { SPRING_FAST } from '../constants';
import { useExplorer } from '../ExplorerContext';
import { ModeSegment } from '../ModeSegment';
import type { PathMode } from '../../../types';

const MODE_DESC: Record<PathMode, string> = {
  buy:  '국내 거래소에서 원화로 비트코인을 사서 개인 지갑으로 받을 때 드는 수수료를 비교합니다.',
  sell: '개인 지갑의 비트코인을 거래소로 보내 원화로 받을 때 드는 수수료를 비교합니다.',
};

// 개인 지갑에서 합칠 UTXO 개수의 상한. 이보다 많은 조각을 한 번에 쓰는 경우는 드물고,
// 입력값이 커질수록 수수료 추정이 실제와 멀어져 비교 기준으로서 쓸모가 떨어진다.
const MAX_WALLET_UTXO = 20;

export function AmountStep() {
  const {
    mode, setMode,
    amount, setAmount, unit, setUnit, amountKrw,
    amountBtcInput, setAmountBtcInput, btcUnit, setBtcUnit,
    walletUtxoCount, setWalletUtxoCount, amountBtc, inputReady,
    walletRegistered, setWalletRegistered,
    error, btcPrice,
    handleSearch, isSearching, searchDest, handleBack,
  } = useExplorer();

  // 매도 입력의 원화 환산. 파는 곳이 국내 거래소이므로 국내 시세(업비트)를 기준으로 삼고,
  // 국내 시세를 아직 못 받았으면 글로벌 시세로 대신하지 않고 null 로 남겨 표시를 보류한다.
  const sellKrwEstimate = btcPrice?.upbitKrw != null && amountBtc > 0
    ? Math.round(amountBtc * btcPrice.upbitKrw)
    : null;
  const ctaLabel = searchDest === 'wizard' ? '내 경로 찾기' : '추천 경로 보기';

  return (
    <>
              <div className="ios-card snow-cap rounded-3xl p-6">
                <ModeSegment mode={mode} onChange={setMode} layoutId="amount-mode-seg" disabled={isSearching} />
                <p className="text-[11px] text-label-tertiary mt-3 mb-5 leading-relaxed">
                  {MODE_DESC[mode]}
                </p>

                <p className="text-xs font-semibold text-label-tertiary uppercase tracking-wider mb-5">
                  {mode === 'sell' ? '판매 수량' : '구매 금액'}
                </p>

                {mode === 'sell' ? (
                  <>
                    <div className="flex items-baseline gap-2">
                      <span className="text-acc-brand text-3xl font-semibold">₿</span>
                      <input
                        type="number"
                        value={amountBtcInput}
                        onChange={e => setAmountBtcInput(e.target.value)}
                        disabled={isSearching}
                        className="flex-1 min-w-0 bg-transparent text-5xl font-bold text-label-primary outline-none
                          [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none
                          tracking-tight disabled:opacity-40"
                        placeholder={btcUnit === 'BTC' ? '0.05' : '5000000'}
                        min="0"
                        step={btcUnit === 'BTC' ? '0.001' : '1000'}
                      />
                      <div className="seg-ctrl inline-flex flex-shrink-0">
                        {(['BTC', 'sats'] as const).map(u => (
                          <motion.button
                            key={u}
                            onClick={() => setBtcUnit(u)}
                            disabled={isSearching}
                            className={`relative px-3.5 py-1.5 text-xs font-semibold rounded-[8px] transition-colors ${
                              btcUnit === u ? 'text-label-primary' : 'text-label-secondary'
                            }`}
                          >
                            {btcUnit === u && (
                              <motion.div
                                layoutId="btc-unit-active"
                                className="absolute inset-0 bg-fill-primary rounded-[8px]"
                                transition={SPRING_FAST}
                              />
                            )}
                            <span className="relative z-10">{u}</span>
                          </motion.button>
                        ))}
                      </div>
                    </div>
                    {/* 원화 환산 — 국내 시세를 못 받아왔으면 추정치를 지어내지 않고 상태를 그대로 알린다 */}
                    <p className="text-sm text-label-tertiary mt-2 num">
                      {sellKrwEstimate != null
                        ? `≈ ₩${sellKrwEstimate.toLocaleString('ko-KR')} (수수료 차감 전)`
                        : '국내 시세를 불러오는 중입니다'}
                    </p>

                    <div className="sep my-5" />

                    {/* UTXO 개수 — 개인 지갑에서 보낼 때의 온체인 수수료를 좌우하는 입력값 */}
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-label-secondary">지갑 UTXO 개수</p>
                        <p className="text-[10px] text-label-tertiary mt-0.5 leading-relaxed">
                          이 금액을 만들려고 지갑에서 합치는 잔액 조각의 수입니다.
                          조각이 많을수록 트랜잭션이 커져 네트워크 수수료가 올라갑니다.
                        </p>
                      </div>
                      <div className="seg-ctrl inline-flex items-center flex-shrink-0">
                        <button
                          onClick={() => setWalletUtxoCount(Math.max(1, walletUtxoCount - 1))}
                          disabled={isSearching || walletUtxoCount <= 1}
                          className="w-8 h-8 rounded-[8px] text-label-secondary hover:text-label-primary disabled:opacity-30 transition-colors"
                          aria-label="UTXO 개수 줄이기"
                        >
                          −
                        </button>
                        <span className="w-8 text-center text-sm font-bold text-label-primary num">{walletUtxoCount}</span>
                        <button
                          onClick={() => setWalletUtxoCount(Math.min(MAX_WALLET_UTXO, walletUtxoCount + 1))}
                          disabled={isSearching || walletUtxoCount >= MAX_WALLET_UTXO}
                          className="w-8 h-8 rounded-[8px] text-label-secondary hover:text-label-primary disabled:opacity-30 transition-colors"
                          aria-label="UTXO 개수 늘리기"
                        >
                          +
                        </button>
                      </div>
                    </div>

                    <div className="sep my-5" />

                    {/* 입금 사전 조건 — 국내 거래소는 입금 출처를 확인하지 못하면 입금을 보류한다 */}
                    <div>
                      <p className="text-xs font-semibold text-label-secondary">보낼 지갑을 거래소에 등록해 두셨나요?</p>
                      <p className="text-[10px] text-label-tertiary mt-0.5 leading-relaxed">
                        국내 거래소는 등록·인증된 지갑에서 온 입금만 바로 반영합니다.
                        등록하지 않은 지갑에서 보내면 입금이 보류되거나 증빙 심사를 거칩니다.
                        아직 안 했다면 지갑에서 국내 거래소로 곧장 보내는 경로는 빼고 보여 드립니다.
                      </p>
                      <div className="seg-ctrl grid grid-cols-2 mt-2.5">
                        {([
                          { value: false, label: '아직 안 했어요' },
                          { value: true,  label: '등록했어요' },
                        ] as const).map(({ value, label }) => (
                          <button
                            key={String(value)}
                            onClick={() => setWalletRegistered(value)}
                            disabled={isSearching}
                            className={`relative py-1.5 text-xs font-semibold rounded-[8px] transition-colors disabled:opacity-40 ${
                              walletRegistered === value ? 'text-label-primary bg-sys-card shadow-card' : 'text-label-tertiary'
                            }`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="flex items-baseline gap-2">
                      <span className="text-acc-brand text-3xl font-semibold">₩</span>
                      <input
                        type="number"
                        value={amount}
                        onChange={e => setAmount(e.target.value)}
                        disabled={isSearching}
                        className="flex-1 min-w-0 bg-transparent text-5xl font-bold text-label-primary outline-none
                          [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none
                          tracking-tight disabled:opacity-40"
                        placeholder="100"
                        min="1"
                      />
                      {/* Unit toggle */}
                      <div className="seg-ctrl inline-flex flex-shrink-0">
                        {(['만원', '억원'] as const).map(u => (
                          <motion.button
                            key={u}
                            onClick={() => setUnit(u)}
                            disabled={isSearching}
                            className={`relative px-4 py-1.5 text-xs font-semibold rounded-[8px] transition-colors ${
                              unit === u ? 'text-label-primary' : 'text-label-secondary'
                            }`}
                          >
                            {unit === u && (
                              <motion.div
                                layoutId="seg-active"
                                className="absolute inset-0 bg-fill-primary rounded-[8px]"
                                transition={SPRING_FAST}
                              />
                            )}
                            <span className="relative z-10">{u}</span>
                          </motion.button>
                        ))}
                      </div>
                    </div>
                    <p className="text-sm text-label-tertiary mt-2 num">
                      = ₩{(amountKrw || 0).toLocaleString('ko-KR')}
                    </p>
                  </>
                )}
              </div>

              {error && (
                <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}
                  className="flex items-center gap-2 p-3 rounded-xl bg-acc-red/10 text-acc-red text-sm">
                  <Warning className="w-4 h-4 flex-shrink-0" />
                  {error}
                </motion.div>
              )}

              <motion.button
                onClick={() => handleSearch(searchDest)}
                disabled={isSearching || !inputReady}
                whileHover={!isSearching && inputReady ? { scale: 1.015, y: -1 } : {}}
                whileTap={!isSearching && inputReady ? { scale: 0.975 } : {}}
                transition={SPRING_FAST}
                className={[
                  'w-full py-4 rounded-2xl font-bold text-sm transition-all flex items-center justify-center gap-2',
                  isSearching
                    ? 'bg-acc-brand/70 text-white cursor-not-allowed'
                    : inputReady
                      ? 'bg-acc-brand text-white shadow-glow-brand btn-pulse cursor-pointer'
                      : 'bg-fill-secondary text-label-disabled cursor-not-allowed',
                ].join(' ')}
              >
                {isSearching ? (
                  <>
                    <motion.div animate={{ rotate: 360 }} transition={{ repeat: Infinity, duration: 1, ease: 'linear' }}>
                      <CircleNotch className="w-4 h-4" />
                    </motion.div>
                    계산 중
                  </>
                ) : (
                  <>
                    <MagnifyingGlass className="w-4 h-4" />
                    {ctaLabel}
                  </>
                )}
              </motion.button>

              <button onClick={handleBack} className="w-full py-2 text-sm text-label-tertiary hover:text-label-secondary transition-colors">
                처음으로
              </button>
    </>
  );
}
