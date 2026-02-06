import { AlertedTransaction, AlertTypology, PersonInfo, PaymentMethod } from "generated/types";

interface TableValue {
  type?: "TableValue";
  headers: string[];
  rows: unknown[][];
}

interface Props {
  person_info: PersonInfo;
  payment_methods: PaymentMethod[];
  transactions_for_user: TableValue | unknown[];
  blocked_transactions_summary: TableValue;
  prior_cases: TableValue;
  associated_unique_reviews: TableValue;
  events: TableValue;
  alert_typologies: AlertTypology[];
  alerted_transactions: AlertedTransaction[];
}

// Helper to safely get table data
const safeTable = (data: unknown): { headers: string[], rows: unknown[][] } => {
  if (!data) return { headers: [], rows: [] };
  if (Array.isArray(data)) return { headers: [], rows: [] };
  const t = data as any;
  return {
    headers: t.headers || [],
    rows: t.rows || []
  };
};

// Helper to get cell value from table row
const getCell = (row: unknown[], headers: string[], column: string): string => {
  const idx = headers.findIndex(h => h.toLowerCase() === column.toLowerCase());
  return idx >= 0 ? String(row[idx] ?? '') : '';
};

// Helper to get raw cell value (for complex objects)
const getCellRaw = (row: unknown[], headers: string[], column: string): unknown => {
  const idx = headers.findIndex(h => h.toLowerCase() === column.toLowerCase());
  return idx >= 0 ? row[idx] : null;
};

// Helper to extract typologies from the nested structure
const extractTypologies = (typologiesData: unknown): Array<{ title: string; description: string }> => {
  if (!typologiesData) return [];
  
  const data = typologiesData as any;
  
  // Handle { type: "List", items: [...] } structure
  if (data.type === 'List' && Array.isArray(data.items)) {
    return data.items.map((item: any) => {
      if (item.type === 'RecordValue' && item.value) {
        return {
          title: item.value.title?.value || item.value.title || '',
          description: item.value.description?.value || item.value.description || ''
        };
      }
      return { title: '', description: '' };
    }).filter((t: any) => t.title);
  }
  
  // Handle direct array
  if (Array.isArray(data)) {
    return data.map((item: any) => ({
      title: item.title?.value || item.title || '',
      description: item.description?.value || item.description || ''
    })).filter((t: any) => t.title);
  }
  
  return [];
};

// Helper to format currency
const formatCurrency = (amount: string) => {
  const num = parseFloat(String(amount).replace(/[^0-9.-]/g, '')) || 0;
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(num);
};

// Helper to format date
const formatDate = (date: string) => {
  if (!date) return '-';
  try {
    return new Date(date).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric'
    });
  } catch {
    return date;
  }
};

const emptyPerson = { name: '', userName: '', dob: '', address: '', phone: '' } as PersonInfo;

export function ReportInterface(props: Props) {
  const safeProps = props || {} as Props;
  
  // Extract data with safe defaults
  const person_info = safeProps.person_info || emptyPerson;
  const payment_methods = Array.isArray(safeProps.payment_methods) ? safeProps.payment_methods : [];
  const alert_typologies = Array.isArray(safeProps.alert_typologies) ? safeProps.alert_typologies : [];
  const alerted_transactions = Array.isArray(safeProps.alerted_transactions) ? safeProps.alerted_transactions : [];
  
  // Convert table data
  const transactions = safeTable(safeProps.transactions_for_user);
  const blocked = safeTable(safeProps.blocked_transactions_summary);
  const priorCases = safeTable(safeProps.prior_cases);
  const reviews = safeTable(safeProps.associated_unique_reviews);
  const events = safeTable(safeProps.events);

  // Calculate stats - risk scores are text: "High", "Medium", "Low"
  const highRiskTransactions = transactions.rows.filter(row => {
    const riskScore = getCell(row, transactions.headers, 'risk_score').toLowerCase();
    return riskScore === 'high';
  });
  
  const mediumRiskTransactions = transactions.rows.filter(row => {
    const riskScore = getCell(row, transactions.headers, 'risk_score').toLowerCase();
    return riskScore === 'medium';
  });

  const uniqueCountries = Array.from(new Set(events.rows.map(row => 
    getCell(row, events.headers, 'country')
  ).filter(Boolean)));

  // High-risk countries list
  const highRiskCountries = ['nigeria', 'russia', 'north korea', 'iran', 'syria', 'cuba', 'venezuela'];
  
  const highRiskCountryEvents = events.rows.filter(row => 
    highRiskCountries.includes(getCell(row, events.headers, 'country').toLowerCase())
  );
  
  const detectedHighRiskCountries = Array.from(new Set(highRiskCountryEvents.map(row =>
    getCell(row, events.headers, 'country')
  )));

  // Check for third-party payment methods (name doesn't match account holder)
  const isNameMatch = (paymentName: string, personName: string): boolean => {
    if (!paymentName || !personName) return true;
    const pnLower = paymentName.toLowerCase().trim();
    const personLower = personName.toLowerCase().trim();
    // Check if names share significant parts
    const personParts = personLower.split(/\s+/);
    const paymentParts = pnLower.split(/\s+/);
    // If at least 2 parts match, consider it the same person
    const matchCount = personParts.filter(part => 
      paymentParts.some(pp => pp === part || part.includes(pp) || pp.includes(part))
    ).length;
    return matchCount >= 2 || pnLower.includes(personLower) || personLower.includes(pnLower);
  };
  
  const thirdPartyPayments = payment_methods.filter(pm => 
    !isNameMatch(pm.name, person_info.name)
  );

  // Check for location changes within 24 hours (impossible travel)
  const detectImpossibleTravel = (): Array<{ date: string; countries: string[] }> => {
    const impossibleDays: Array<{ date: string; countries: string[] }> = [];
    
    // Group events by date (just the date part, not time)
    const eventsByDate: Record<string, Set<string>> = {};
    events.rows.forEach(row => {
      const dateStr = getCell(row, events.headers, 'date');
      const country = getCell(row, events.headers, 'country');
      if (dateStr && country) {
        const dateOnly = dateStr.split(' ')[0]; // Get just YYYY-MM-DD part
        if (!eventsByDate[dateOnly]) {
          eventsByDate[dateOnly] = new Set();
        }
        eventsByDate[dateOnly].add(country);
      }
    });
    
    // Find dates with multiple countries
    Object.entries(eventsByDate).forEach(([date, countries]) => {
      if (countries.size > 1) {
        impossibleDays.push({ date, countries: Array.from(countries) });
      }
    });
    
    return impossibleDays;
  };
  
  const impossibleTravelDays = detectImpossibleTravel();

  const [activeTab, setActiveTab] = React.useState('overview');

  return (
    <div style={styles.container}>
      {/* Header */}
      <div style={styles.header}>
        <div style={styles.headerContent}>
          <div style={styles.headerLeft}>
            <div style={styles.logo}>
              <svg width="28" height="28" viewBox="0 0 24 24" fill="none">
                <path d="M12 2L2 7L12 12L22 7L12 2Z" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                <path d="M2 17L12 22L22 17" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                <path d="M2 12L12 17L22 12" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </div>
            <div>
              <h1 style={styles.headerTitle}>Investigation Report</h1>
              <p style={styles.headerSubtitle}>{person_info.userName} • {person_info.name}</p>
            </div>
          </div>
          <div style={styles.headerRight}>
            <span style={styles.alertBadge}>{alert_typologies.length} Alert Types</span>
            <span style={styles.dateBadge}>{new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}</span>
          </div>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div style={styles.tabBar}>
        <div style={styles.tabContainer}>
          {['overview', 'transactions', 'events', 'reviews', 'details'].map(tab => (
            <button
              key={tab}
              onClick={() => setActiveTab(tab)}
              style={{
                ...styles.tab,
                ...(activeTab === tab ? styles.tabActive : {})
              }}
            >
              {tab.charAt(0).toUpperCase() + tab.slice(1)}
            </button>
          ))}
        </div>
      </div>

      <div style={styles.main}>
        {/* Overview Tab */}
        {activeTab === 'overview' && (
          <>
            {/* Person Info Card */}
            <div style={styles.personCard}>
              <div style={styles.personAvatar}>
                {(person_info.name || 'U').split(' ').map(n => n?.[0] || '').join('').toUpperCase() || 'U'}
              </div>
              <div style={styles.personDetails}>
                <h2 style={styles.personName}>{person_info.name}</h2>
                <p style={styles.personUsername}>@{person_info.userName}</p>
                <div style={styles.personMeta}>
                  <span style={styles.metaItem}>DOB: {person_info.dob}</span>
                  <span style={styles.metaItem}>{person_info.address}</span>
                  <span style={styles.metaItem}>{person_info.phone}</span>
                </div>
              </div>
            </div>

            {/* Stats Grid */}
            <div style={styles.statsGridWide}>
              <div style={styles.statCard}>
                <div style={styles.statLabel}>Alerted TXs</div>
                <div style={{ ...styles.statValue, color: alerted_transactions.length > 0 ? '#dc2626' : '#16a34a' }}>
                  {alerted_transactions.length}
                </div>
                <div style={styles.statSubtext}>Flagged transactions</div>
              </div>
              <div style={styles.statCard}>
                <div style={styles.statLabel}>High Risk TXs</div>
                <div style={{ ...styles.statValue, color: highRiskTransactions.length > 0 ? '#dc2626' : '#16a34a' }}>
                  {highRiskTransactions.length}
                </div>
                <div style={styles.statSubtext}>{mediumRiskTransactions.length} medium risk</div>
              </div>
              <div style={styles.statCard}>
                <div style={styles.statLabel}>Blocked TXs</div>
                <div style={{ ...styles.statValue, color: blocked.rows.length > 0 ? '#dc2626' : '#16a34a' }}>
                  {blocked.rows.length}
                </div>
                <div style={styles.statSubtext}>Previously blocked</div>
              </div>
              <div style={styles.statCard}>
                <div style={styles.statLabel}>Prior Cases</div>
                <div style={styles.statValue}>{priorCases.rows.length}</div>
                <div style={styles.statSubtext}>{reviews.rows.length} reviews</div>
              </div>
              <div style={styles.statCard}>
                <div style={styles.statLabel}>High-Risk Events</div>
                <div style={{ ...styles.statValue, color: highRiskCountryEvents.length > 0 ? '#dc2626' : '#16a34a' }}>
                  {highRiskCountryEvents.length}
                </div>
                <div style={styles.statSubtext}>{detectedHighRiskCountries.length > 0 ? detectedHighRiskCountries.join(', ') : 'No high-risk countries'}</div>
              </div>
              <div style={styles.statCard}>
                <div style={styles.statLabel}>3rd Party Payments</div>
                <div style={{ ...styles.statValue, color: thirdPartyPayments.length > 0 ? '#dc2626' : '#16a34a' }}>
                  {thirdPartyPayments.length}
                </div>
                <div style={styles.statSubtext}>{thirdPartyPayments.length > 0 ? thirdPartyPayments.map(p => p.name).join(', ') : 'All names match'}</div>
              </div>
              <div style={styles.statCard}>
                <div style={styles.statLabel}>Impossible Travel</div>
                <div style={{ ...styles.statValue, color: impossibleTravelDays.length > 0 ? '#dc2626' : '#16a34a' }}>
                  {impossibleTravelDays.length}
                </div>
                <div style={styles.statSubtext}>{impossibleTravelDays.length > 0 ? 'Multiple countries same day' : 'No suspicious travel'}</div>
              </div>
              <div style={styles.statCard}>
                <div style={styles.statLabel}>Payment Methods</div>
                <div style={styles.statValue}>{payment_methods.length}</div>
                <div style={styles.statSubtext}>{payment_methods.filter(p => p.is_blacklisted).length} blacklisted</div>
              </div>
            </div>

            {/* Alert Typologies */}
            <div style={styles.section}>
              <h3 style={styles.sectionTitle}>Alert Typologies</h3>
              <div style={styles.typologiesGrid}>
                {alert_typologies.map((typology, index) => (
                  <div key={index} style={styles.typologyCard}>
                    <div style={styles.typologyIcon}>
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
                        <path d="M12 9V13M12 17H12.01M5.07 19H18.93C20.47 19 21.42 17.33 20.65 16L13.72 4C12.95 2.67 11.05 2.67 10.28 4L3.35 16C2.58 17.33 3.53 19 5.07 19Z" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                    </div>
                    <div>
                      <h4 style={styles.typologyTitle}>{typology.title}</h4>
                      <p style={styles.typologyDesc}>{typology.description}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Payment Methods */}
            <div style={styles.section}>
              <h3 style={styles.sectionTitle}>Payment Methods</h3>
              <div style={styles.paymentGrid}>
                {payment_methods.map((pm, index) => {
                  const isThirdParty = !isNameMatch(pm.name, person_info.name);
                  return (
                    <div key={index} style={{
                      ...styles.paymentCard,
                      ...(pm.is_blacklisted ? styles.paymentCardBlacklisted : {}),
                      ...(isThirdParty && !pm.is_blacklisted ? styles.paymentCardThirdParty : {})
                    }}>
                      <div style={styles.paymentIcon}>
                        {pm.type?.toLowerCase().includes('card') ? '💳' : 
                         pm.type?.toLowerCase().includes('bank') ? '🏦' : 
                         pm.type?.toLowerCase().includes('wire') || pm.type?.toLowerCase().includes('fedwire') ? '🔌' : '💰'}
                      </div>
                      <div style={styles.paymentInfo}>
                        <div style={styles.paymentName}>{pm.name}</div>
                        <div style={styles.paymentType}>{pm.type} • {pm.details}</div>
                        <div style={styles.paymentBadges}>
                          {pm.is_blacklisted && <span style={styles.blacklistBadge}>BLACKLISTED</span>}
                          {isThirdParty && <span style={styles.thirdPartyBadge}>THIRD PARTY</span>}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Blocked Transactions Summary */}
            {blocked.rows.length > 0 && (
              <div style={styles.section}>
                <h3 style={{ ...styles.sectionTitle, color: '#dc2626' }}>⚠️ Blocked Transactions</h3>
                <div style={styles.tableContainer}>
                  <table style={styles.table}>
                    <thead>
                      <tr>
                        {blocked.headers.map((header, i) => (
                          <th key={i} style={styles.th}>{header}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {blocked.rows.map((row, index) => (
                        <tr key={index} style={{ backgroundColor: '#fef2f2' }}>
                          {row.map((cell, i) => (
                            <td key={i} style={styles.td}>{String(cell)}</td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </>
        )}

        {/* Transactions Tab */}
        {activeTab === 'transactions' && (
          <>
            {/* Alerted Transactions */}
            <div style={styles.section}>
              <h3 style={styles.sectionTitle}>Alerted Transactions ({alerted_transactions.length})</h3>
              <div style={styles.tableContainer}>
                <table style={styles.table}>
                  <thead>
                    <tr>
                      <th style={styles.th}>Transaction ID</th>
                      <th style={styles.th}>User ID</th>
                      <th style={styles.th}>Direction</th>
                      <th style={styles.th}>Amount</th>
                      <th style={styles.th}>Date</th>
                    </tr>
                  </thead>
                  <tbody>
                    {alerted_transactions.map((tx, index) => (
                      <tr key={index} style={index % 2 === 0 ? styles.trEven : styles.trOdd}>
                        <td style={styles.td}><code style={styles.code}>{tx.transaction_id}</code></td>
                        <td style={styles.td}>{tx.user_id}</td>
                        <td style={styles.td}>
                          <span style={{
                            ...styles.directionBadge,
                            backgroundColor: tx.direction?.toLowerCase().includes('receive') ? '#dcfce7' : '#fef3c7',
                            color: tx.direction?.toLowerCase().includes('receive') ? '#166534' : '#92400e',
                          }}>
                            {tx.direction?.toLowerCase().includes('receive') ? '↓' : '↑'} {tx.direction}
                          </span>
                        </td>
                        <td style={styles.td}><strong>{tx.amount}</strong></td>
                        <td style={styles.td}>{formatDate(tx.date)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* User Transactions with Risk Scores */}
            {transactions.rows.length > 0 && (
              <div style={styles.section}>
                <h3 style={styles.sectionTitle}>All User Transactions ({transactions.rows.length})</h3>
                <div style={styles.tableContainer}>
                  <table style={styles.table}>
                    <thead>
                      <tr>
                        <th style={styles.th}>ID</th>
                        <th style={styles.th}>Direction</th>
                        <th style={styles.th}>Amount</th>
                        <th style={styles.th}>Date</th>
                        <th style={styles.th}>Address</th>
                        <th style={styles.th}>Coin</th>
                        <th style={styles.th}>TX Hash</th>
                        <th style={styles.th}>Risk Score</th>
                      </tr>
                    </thead>
                    <tbody>
                      {transactions.rows.map((row, index) => {
                        const riskScore = getCell(row, transactions.headers, 'risk_score').toLowerCase();
                        const isHighRisk = riskScore === 'high';
                        const isMediumRisk = riskScore === 'medium';
                        const isLowRisk = riskScore === 'low';
                        
                        return (
                          <tr key={index} style={{
                            ...(index % 2 === 0 ? styles.trEven : styles.trOdd),
                            ...(isHighRisk ? styles.highRiskRow : {}),
                            ...(isMediumRisk ? styles.mediumRiskRow : {}),
                            ...(isLowRisk ? styles.lowRiskRow : {})
                          }}>
                            <td style={styles.td}><code style={styles.code}>{getCell(row, transactions.headers, 'id')}</code></td>
                            <td style={styles.td}>
                              <span style={{
                                ...styles.directionBadge,
                                backgroundColor: getCell(row, transactions.headers, 'direction').toLowerCase().includes('receive') ? '#dcfce7' : '#fef3c7',
                                color: getCell(row, transactions.headers, 'direction').toLowerCase().includes('receive') ? '#166534' : '#92400e',
                              }}>
                                {getCell(row, transactions.headers, 'direction')}
                              </span>
                            </td>
                            <td style={styles.td}><strong>{getCell(row, transactions.headers, 'amount')}</strong></td>
                            <td style={styles.td}>{formatDate(getCell(row, transactions.headers, 'date'))}</td>
                            <td style={styles.td}>
                              <code style={styles.addressCode}>
                                {getCell(row, transactions.headers, 'address') ? 
                                  getCell(row, transactions.headers, 'address').slice(0, 16) + '...' : '-'}
                              </code>
                            </td>
                            <td style={styles.td}>
                              {getCell(row, transactions.headers, 'coin') && (
                                <span style={styles.coinBadge}>{getCell(row, transactions.headers, 'coin')}</span>
                              )}
                            </td>
                            <td style={styles.td}>
                              <code style={styles.addressCode}>
                                {getCell(row, transactions.headers, 'tx_hash') ? 
                                  getCell(row, transactions.headers, 'tx_hash').slice(0, 16) + '...' : '-'}
                              </code>
                            </td>
                            <td style={styles.td}>
                              {isHighRisk && (
                                <span style={styles.riskBadgeHigh}>
                                  🔴 HIGH RISK
                                </span>
                              )}
                              {isMediumRisk && (
                                <span style={styles.riskBadgeMedium}>
                                  🟡 MEDIUM
                                </span>
                              )}
                              {isLowRisk && (
                                <span style={styles.riskBadgeLow}>
                                  🟢 LOW
                                </span>
                              )}
                              {!riskScore && '-'}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {transactions.rows.length === 0 && (
              <div style={styles.emptyState}>
                <p>No transaction data available</p>
              </div>
            )}
          </>
        )}

        {/* Events Tab */}
        {activeTab === 'events' && (
          <>
            {/* Impossible Travel Alert */}
            {impossibleTravelDays.length > 0 && (
              <div style={styles.alertBanner}>
                <div style={styles.alertBannerIcon}>⚠️</div>
                <div style={styles.alertBannerContent}>
                  <div style={styles.alertBannerTitle}>Impossible Travel Detected</div>
                  <div style={styles.alertBannerDesc}>
                    Multiple countries accessed within the same day - potential account compromise or VPN usage
                  </div>
                  <div style={styles.impossibleTravelList}>
                    {impossibleTravelDays.map((day, i) => (
                      <div key={i} style={styles.impossibleTravelItem}>
                        <span style={styles.impossibleTravelDate}>{formatDate(day.date)}</span>
                        <span style={styles.impossibleTravelArrow}>→</span>
                        <span style={styles.impossibleTravelCountries}>
                          {day.countries.map((c, j) => (
                            <span key={j} style={{
                              ...styles.impossibleTravelCountry,
                              ...(highRiskCountries.includes(c.toLowerCase()) ? { backgroundColor: '#dc2626', color: '#fff' } : {})
                            }}>
                              {c}
                            </span>
                          ))}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* High-Risk Country Alert */}
            {highRiskCountryEvents.length > 0 && (
              <div style={styles.alertBannerRed}>
                <div style={styles.alertBannerIcon}>🚨</div>
                <div style={styles.alertBannerContent}>
                  <div style={styles.alertBannerTitle}>High-Risk Country Activity</div>
                  <div style={styles.alertBannerDesc}>
                    {highRiskCountryEvents.length} events from high-risk countries: {detectedHighRiskCountries.join(', ')}
                  </div>
                </div>
              </div>
            )}

            <div style={styles.section}>
              <div style={styles.sectionHeaderRow}>
                <h3 style={styles.sectionTitle}>User Events ({events.rows.length})</h3>
                <span style={styles.sectionSubtext}>{uniqueCountries.length} unique countries</span>
              </div>
              <div style={styles.tableContainer}>
              <table style={styles.table}>
                <thead>
                  <tr>
                    <th style={styles.th}>Date</th>
                    <th style={styles.th}>Action</th>
                    <th style={styles.th}>IP Address</th>
                    <th style={styles.th}>Country</th>
                  </tr>
                </thead>
                <tbody>
                  {events.rows.map((row, index) => {
                    const country = getCell(row, events.headers, 'country');
                    const isHighRiskCountry = highRiskCountries.includes(country.toLowerCase());
                    
                    return (
                      <tr key={index} style={{
                        ...(index % 2 === 0 ? styles.trEven : styles.trOdd),
                        ...(isHighRiskCountry ? { backgroundColor: '#fef2f2' } : {})
                      }}>
                        <td style={styles.td}>{formatDate(getCell(row, events.headers, 'date'))}</td>
                        <td style={styles.td}>
                          <span style={styles.actionBadge}>{getCell(row, events.headers, 'action')}</span>
                        </td>
                        <td style={styles.td}><code style={styles.code}>{getCell(row, events.headers, 'ip_address')}</code></td>
                        <td style={styles.td}>
                          <span style={{
                            ...styles.countryBadge,
                            ...(isHighRiskCountry ? { backgroundColor: '#fecaca', color: '#991b1b' } : {})
                          }}>
                            {country || '-'}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            </div>
          </>
        )}

        {/* Reviews Tab */}
        {activeTab === 'reviews' && (
          <>
            {/* Prior Cases */}
            <div style={styles.section}>
              <h3 style={styles.sectionTitle}>Prior Cases ({priorCases.rows.length})</h3>
              <div style={styles.casesGrid}>
                {priorCases.rows.map((row, index) => {
                  const caseId = getCell(row, priorCases.headers, 'case_id');
                  return (
                    <div key={index} style={styles.caseCard}>
                      <span style={styles.caseIcon}>📋</span>
                      <code style={styles.caseId}>{caseId}</code>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Associated Reviews */}
            <div style={styles.section}>
              <h3 style={styles.sectionTitle}>Associated Reviews ({reviews.rows.length})</h3>
              <div style={styles.reviewsList}>
                {reviews.rows.map((row, index) => {
                  const reviewId = getCell(row, reviews.headers, 'review_id');
                  const startDate = getCell(row, reviews.headers, 'review_date_start');
                  const endDate = getCell(row, reviews.headers, 'review_date_end');
                  const summary = getCell(row, reviews.headers, 'summary');
                  const typologiesRaw = getCellRaw(row, reviews.headers, 'typologies');
                  const typologies = extractTypologies(typologiesRaw);
                  
                  return (
                    <div key={index} style={styles.reviewCardLarge}>
                      <div style={styles.reviewHeader}>
                        <code style={styles.reviewId}>{reviewId}</code>
                        <span style={styles.reviewDates}>{startDate} — {endDate}</span>
                      </div>
                      
                      {/* Typologies for this review */}
                      {typologies.length > 0 && (
                        <div style={styles.reviewTypologies}>
                          <div style={styles.reviewTypologiesLabel}>Alert Typologies:</div>
                          <div style={styles.reviewTypologiesGrid}>
                            {typologies.map((typ, i) => (
                              <div key={i} style={styles.reviewTypologyChip}>
                                <span style={styles.typologyChipIcon}>⚠️</span>
                                <div>
                                  <div style={styles.typologyChipTitle}>{typ.title}</div>
                                  <div style={styles.typologyChipDesc}>{typ.description}</div>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                      
                      {typologies.length === 0 && (
                        <div style={styles.noTypologies}>No typologies for this review</div>
                      )}
                      
                      <div style={styles.reviewSummarySection}>
                        <div style={styles.reviewSummaryLabel}>Summary:</div>
                        <p style={styles.reviewSummary}>{summary || 'No summary available'}</p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </>
        )}

        {/* Details Tab */}
        {activeTab === 'details' && (
          <>
            {/* Full Person Info */}
            <div style={styles.section}>
              <h3 style={styles.sectionTitle}>Person Details</h3>
              <div style={styles.detailsCard}>
                <div style={styles.detailRow}>
                  <span style={styles.detailLabel}>Full Name</span>
                  <span style={styles.detailValue}>{person_info.name}</span>
                </div>
                <div style={styles.detailRow}>
                  <span style={styles.detailLabel}>Username</span>
                  <span style={styles.detailValue}>@{person_info.userName}</span>
                </div>
                <div style={styles.detailRow}>
                  <span style={styles.detailLabel}>Date of Birth</span>
                  <span style={styles.detailValue}>{person_info.dob}</span>
                </div>
                <div style={styles.detailRow}>
                  <span style={styles.detailLabel}>Address</span>
                  <span style={styles.detailValue}>{person_info.address}</span>
                </div>
                <div style={styles.detailRow}>
                  <span style={styles.detailLabel}>Phone</span>
                  <span style={styles.detailValue}>{person_info.phone}</span>
                </div>
              </div>
            </div>

            {/* Payment Methods Table */}
            <div style={styles.section}>
              <h3 style={styles.sectionTitle}>Payment Methods</h3>
              <div style={styles.tableContainer}>
                <table style={styles.table}>
                  <thead>
                    <tr>
                      <th style={styles.th}>Name</th>
                      <th style={styles.th}>Type</th>
                      <th style={styles.th}>Details</th>
                      <th style={styles.th}>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {payment_methods.map((pm, index) => {
                      const isThirdParty = !isNameMatch(pm.name, person_info.name);
                      return (
                        <tr key={index} style={{
                          ...(index % 2 === 0 ? styles.trEven : styles.trOdd),
                          ...(pm.is_blacklisted ? { backgroundColor: '#fef2f2' } : {}),
                          ...(isThirdParty && !pm.is_blacklisted ? { backgroundColor: '#fefce8' } : {})
                        }}>
                          <td style={styles.td}>{pm.name}</td>
                          <td style={styles.td}>{pm.type}</td>
                          <td style={styles.td}>{pm.details}</td>
                          <td style={styles.td}>
                            <div style={styles.paymentBadges}>
                              {pm.is_blacklisted && <span style={styles.blacklistBadge}>BLACKLISTED</span>}
                              {isThirdParty && <span style={styles.thirdPartyBadge}>THIRD PARTY</span>}
                              {!pm.is_blacklisted && !isThirdParty && <span style={{ color: '#16a34a' }}>Active</span>}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}

        {/* Footer */}
        <div style={styles.footer}>
          <p style={styles.footerText}>
            Investigation Report for {person_info.userName} • Generated {new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}
          </p>
        </div>
      </div>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  container: {
    minHeight: '100vh',
    backgroundColor: '#f8fafc',
    fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Ubuntu, sans-serif',
  },
  header: {
    background: 'linear-gradient(135deg, #1e293b 0%, #334155 100%)',
    padding: '24px 48px',
    borderBottom: '1px solid #334155',
  },
  headerContent: {
    maxWidth: '1400px',
    margin: '0 auto',
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  headerLeft: {
    display: 'flex',
    alignItems: 'center',
    gap: '16px',
    color: '#ffffff',
  },
  logo: {
    width: '48px',
    height: '48px',
    backgroundColor: 'rgba(255,255,255,0.1)',
    borderRadius: '12px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: '24px',
    fontWeight: 700,
    margin: 0,
  },
  headerSubtitle: {
    fontSize: '14px',
    color: '#94a3b8',
    margin: '4px 0 0 0',
  },
  headerRight: {
    display: 'flex',
    gap: '12px',
  },
  alertBadge: {
    backgroundColor: '#fef3c7',
    color: '#92400e',
    padding: '8px 16px',
    borderRadius: '8px',
    fontSize: '14px',
    fontWeight: 600,
  },
  dateBadge: {
    backgroundColor: 'rgba(255,255,255,0.1)',
    color: '#ffffff',
    padding: '8px 16px',
    borderRadius: '8px',
    fontSize: '14px',
  },
  tabBar: {
    backgroundColor: '#ffffff',
    borderBottom: '1px solid #e2e8f0',
    padding: '0 48px',
  },
  tabContainer: {
    maxWidth: '1400px',
    margin: '0 auto',
    display: 'flex',
    gap: '8px',
  },
  tab: {
    padding: '16px 24px',
    fontSize: '14px',
    fontWeight: 500,
    color: '#64748b',
    backgroundColor: 'transparent',
    border: 'none',
    borderBottom: '2px solid transparent',
    cursor: 'pointer',
  },
  tabActive: {
    color: '#1e293b',
    borderBottomColor: '#3b82f6',
  },
  main: {
    maxWidth: '1400px',
    margin: '0 auto',
    padding: '32px 48px',
  },
  personCard: {
    backgroundColor: '#ffffff',
    borderRadius: '16px',
    padding: '24px',
    display: 'flex',
    alignItems: 'center',
    gap: '24px',
    marginBottom: '24px',
    boxShadow: '0 1px 3px rgba(0,0,0,0.1)',
  },
  personAvatar: {
    width: '80px',
    height: '80px',
    borderRadius: '50%',
    backgroundColor: '#3b82f6',
    color: '#ffffff',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontSize: '28px',
    fontWeight: 700,
  },
  personDetails: {
    flex: 1,
  },
  personName: {
    fontSize: '24px',
    fontWeight: 700,
    color: '#1e293b',
    margin: 0,
  },
  personUsername: {
    fontSize: '16px',
    color: '#64748b',
    margin: '4px 0 12px 0',
  },
  personMeta: {
    display: 'flex',
    gap: '24px',
    flexWrap: 'wrap' as const,
  },
  metaItem: {
    fontSize: '14px',
    color: '#475569',
  },
  statsGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(6, 1fr)',
    gap: '16px',
    marginBottom: '32px',
  },
  statsGridWide: {
    display: 'grid',
    gridTemplateColumns: 'repeat(4, 1fr)',
    gap: '16px',
    marginBottom: '32px',
  },
  statCard: {
    backgroundColor: '#ffffff',
    borderRadius: '12px',
    padding: '20px',
    boxShadow: '0 1px 3px rgba(0,0,0,0.08)',
  },
  statLabel: {
    fontSize: '12px',
    fontWeight: 600,
    color: '#64748b',
    textTransform: 'uppercase' as const,
    letterSpacing: '0.5px',
  },
  statValue: {
    fontSize: '28px',
    fontWeight: 700,
    color: '#1e293b',
    margin: '4px 0',
  },
  statSubtext: {
    fontSize: '12px',
    color: '#94a3b8',
  },
  section: {
    marginBottom: '32px',
  },
  sectionTitle: {
    fontSize: '18px',
    fontWeight: 600,
    color: '#1e293b',
    margin: '0 0 16px 0',
  },
  sectionSubtext: {
    fontSize: '13px',
    color: '#64748b',
    fontWeight: 500,
  },
  sectionHeaderRow: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: '16px',
  },
  typologiesGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(2, 1fr)',
    gap: '16px',
  },
  typologyCard: {
    backgroundColor: '#ffffff',
    borderRadius: '12px',
    padding: '20px',
    display: 'flex',
    gap: '16px',
    boxShadow: '0 1px 3px rgba(0,0,0,0.08)',
    border: '1px solid #e2e8f0',
  },
  typologyIcon: {
    width: '40px',
    height: '40px',
    backgroundColor: '#fef3c7',
    borderRadius: '10px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    color: '#d97706',
    flexShrink: 0,
  },
  typologyTitle: {
    fontSize: '15px',
    fontWeight: 600,
    color: '#1e293b',
    margin: '0 0 6px 0',
  },
  typologyDesc: {
    fontSize: '14px',
    color: '#64748b',
    margin: 0,
    lineHeight: 1.5,
  },
  paymentGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(2, 1fr)',
    gap: '16px',
  },
  paymentCard: {
    backgroundColor: '#ffffff',
    borderRadius: '12px',
    padding: '16px',
    display: 'flex',
    alignItems: 'center',
    gap: '12px',
    boxShadow: '0 1px 3px rgba(0,0,0,0.08)',
    border: '1px solid #e2e8f0',
  },
  paymentCardBlacklisted: {
    backgroundColor: '#fef2f2',
    border: '1px solid #fecaca',
  },
  paymentCardThirdParty: {
    backgroundColor: '#fefce8',
    border: '1px solid #fde047',
  },
  paymentIcon: {
    fontSize: '24px',
  },
  paymentInfo: {
    flex: 1,
  },
  paymentName: {
    fontSize: '14px',
    fontWeight: 600,
    color: '#1e293b',
  },
  paymentType: {
    fontSize: '12px',
    color: '#64748b',
    marginTop: '2px',
  },
  paymentBadges: {
    display: 'flex',
    gap: '6px',
    marginTop: '6px',
    flexWrap: 'wrap' as const,
  },
  blacklistBadge: {
    display: 'inline-block',
    backgroundColor: '#dc2626',
    color: '#ffffff',
    fontSize: '10px',
    fontWeight: 700,
    padding: '2px 6px',
    borderRadius: '4px',
  },
  thirdPartyBadge: {
    display: 'inline-block',
    backgroundColor: '#ca8a04',
    color: '#ffffff',
    fontSize: '10px',
    fontWeight: 700,
    padding: '2px 6px',
    borderRadius: '4px',
  },
  tableContainer: {
    backgroundColor: '#ffffff',
    borderRadius: '12px',
    overflow: 'hidden',
    boxShadow: '0 1px 3px rgba(0,0,0,0.08)',
    border: '1px solid #e2e8f0',
  },
  table: {
    width: '100%',
    borderCollapse: 'collapse' as const,
  },
  th: {
    textAlign: 'left' as const,
    padding: '14px 16px',
    fontSize: '12px',
    fontWeight: 600,
    color: '#64748b',
    textTransform: 'uppercase' as const,
    letterSpacing: '0.5px',
    backgroundColor: '#f8fafc',
    borderBottom: '1px solid #e2e8f0',
  },
  td: {
    padding: '14px 16px',
    fontSize: '14px',
    color: '#334155',
    borderBottom: '1px solid #f1f5f9',
  },
  trEven: {
    backgroundColor: '#ffffff',
  },
  trOdd: {
    backgroundColor: '#f8fafc',
  },
  code: {
    fontFamily: '"SF Mono", "Fira Code", monospace',
    fontSize: '12px',
    backgroundColor: '#f1f5f9',
    padding: '4px 8px',
    borderRadius: '6px',
    color: '#6366f1',
  },
  directionBadge: {
    display: 'inline-block',
    padding: '4px 10px',
    borderRadius: '6px',
    fontSize: '12px',
    fontWeight: 500,
  },
  coinBadge: {
    display: 'inline-block',
    backgroundColor: '#e0e7ff',
    color: '#4338ca',
    padding: '4px 8px',
    borderRadius: '6px',
    fontSize: '11px',
    fontWeight: 600,
  },
  addressCode: {
    fontFamily: '"SF Mono", "Fira Code", monospace',
    fontSize: '11px',
    color: '#64748b',
  },
  riskBadge: {
    display: 'inline-block',
    padding: '4px 10px',
    borderRadius: '6px',
    fontSize: '12px',
    fontWeight: 600,
    textTransform: 'uppercase' as const,
  },
  highRiskRow: {
    backgroundColor: '#fef2f2',
    borderLeft: '4px solid #dc2626',
  },
  mediumRiskRow: {
    backgroundColor: '#fffbeb',
    borderLeft: '4px solid #f59e0b',
  },
  lowRiskRow: {
    backgroundColor: '#f0fdf4',
    borderLeft: '4px solid #16a34a',
  },
  riskBadgeHigh: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '4px',
    padding: '6px 12px',
    borderRadius: '6px',
    fontSize: '12px',
    fontWeight: 700,
    backgroundColor: '#dc2626',
    color: '#ffffff',
    letterSpacing: '0.5px',
  },
  riskBadgeMedium: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '4px',
    padding: '6px 12px',
    borderRadius: '6px',
    fontSize: '12px',
    fontWeight: 700,
    backgroundColor: '#f59e0b',
    color: '#ffffff',
    letterSpacing: '0.5px',
  },
  riskBadgeLow: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '4px',
    padding: '6px 12px',
    borderRadius: '6px',
    fontSize: '12px',
    fontWeight: 600,
    backgroundColor: '#16a34a',
    color: '#ffffff',
    letterSpacing: '0.5px',
  },
  actionBadge: {
    display: 'inline-block',
    backgroundColor: '#f1f5f9',
    color: '#475569',
    padding: '4px 10px',
    borderRadius: '6px',
    fontSize: '12px',
    fontWeight: 500,
  },
  countryList: {
    display: 'flex',
    gap: '8px',
    flexWrap: 'wrap' as const,
  },
  countryBadge: {
    display: 'inline-block',
    backgroundColor: '#e0f2fe',
    color: '#0369a1',
    padding: '4px 10px',
    borderRadius: '6px',
    fontSize: '12px',
    fontWeight: 500,
  },
  casesGrid: {
    display: 'flex',
    flexWrap: 'wrap' as const,
    gap: '12px',
  },
  caseCard: {
    backgroundColor: '#ffffff',
    borderRadius: '8px',
    padding: '12px 16px',
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
    boxShadow: '0 1px 3px rgba(0,0,0,0.08)',
    border: '1px solid #e2e8f0',
  },
  caseIcon: {
    fontSize: '16px',
  },
  caseId: {
    fontFamily: '"SF Mono", "Fira Code", monospace',
    fontSize: '13px',
    color: '#6366f1',
  },
  reviewsGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(2, 1fr)',
    gap: '16px',
  },
  reviewsList: {
    display: 'flex',
    flexDirection: 'column' as const,
    gap: '20px',
  },
  reviewCard: {
    backgroundColor: '#ffffff',
    borderRadius: '12px',
    padding: '20px',
    boxShadow: '0 1px 3px rgba(0,0,0,0.08)',
    border: '1px solid #e2e8f0',
  },
  reviewCardLarge: {
    backgroundColor: '#ffffff',
    borderRadius: '12px',
    padding: '24px',
    boxShadow: '0 1px 3px rgba(0,0,0,0.08)',
    border: '1px solid #e2e8f0',
  },
  reviewHeader: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: '16px',
    paddingBottom: '12px',
    borderBottom: '1px solid #e2e8f0',
  },
  reviewId: {
    fontFamily: '"SF Mono", "Fira Code", monospace',
    fontSize: '14px',
    backgroundColor: '#f1f5f9',
    padding: '6px 12px',
    borderRadius: '6px',
    color: '#6366f1',
    fontWeight: 600,
  },
  reviewDates: {
    fontSize: '13px',
    color: '#64748b',
    fontWeight: 500,
  },
  reviewTypologies: {
    marginBottom: '16px',
  },
  reviewTypologiesLabel: {
    fontSize: '12px',
    fontWeight: 600,
    color: '#64748b',
    textTransform: 'uppercase' as const,
    letterSpacing: '0.5px',
    marginBottom: '10px',
  },
  reviewTypologiesGrid: {
    display: 'flex',
    flexDirection: 'column' as const,
    gap: '10px',
  },
  reviewTypologyChip: {
    display: 'flex',
    alignItems: 'flex-start',
    gap: '10px',
    backgroundColor: '#fef3c7',
    padding: '12px',
    borderRadius: '8px',
    border: '1px solid #fcd34d',
  },
  typologyChipIcon: {
    fontSize: '16px',
    flexShrink: 0,
  },
  typologyChipTitle: {
    fontSize: '13px',
    fontWeight: 600,
    color: '#92400e',
    marginBottom: '4px',
  },
  typologyChipDesc: {
    fontSize: '12px',
    color: '#78350f',
    lineHeight: 1.4,
  },
  noTypologies: {
    fontSize: '13px',
    color: '#94a3b8',
    fontStyle: 'italic' as const,
    marginBottom: '16px',
  },
  reviewSummarySection: {
    marginTop: '16px',
    paddingTop: '16px',
    borderTop: '1px solid #e2e8f0',
  },
  reviewSummaryLabel: {
    fontSize: '12px',
    fontWeight: 600,
    color: '#64748b',
    textTransform: 'uppercase' as const,
    letterSpacing: '0.5px',
    marginBottom: '8px',
  },
  reviewSummary: {
    fontSize: '14px',
    color: '#475569',
    margin: 0,
    lineHeight: 1.6,
  },
  detailsCard: {
    backgroundColor: '#ffffff',
    borderRadius: '12px',
    overflow: 'hidden',
    boxShadow: '0 1px 3px rgba(0,0,0,0.08)',
    border: '1px solid #e2e8f0',
  },
  detailRow: {
    display: 'flex',
    padding: '16px 20px',
    borderBottom: '1px solid #f1f5f9',
  },
  detailLabel: {
    width: '160px',
    fontSize: '14px',
    fontWeight: 500,
    color: '#64748b',
  },
  detailValue: {
    flex: 1,
    fontSize: '14px',
    color: '#1e293b',
  },
  emptyState: {
    backgroundColor: '#ffffff',
    borderRadius: '12px',
    padding: '40px',
    textAlign: 'center' as const,
    color: '#64748b',
  },
  alertBanner: {
    backgroundColor: '#fef3c7',
    border: '2px solid #f59e0b',
    borderRadius: '12px',
    padding: '20px',
    marginBottom: '24px',
    display: 'flex',
    gap: '16px',
    alignItems: 'flex-start',
  },
  alertBannerRed: {
    backgroundColor: '#fef2f2',
    border: '2px solid #dc2626',
    borderRadius: '12px',
    padding: '20px',
    marginBottom: '24px',
    display: 'flex',
    gap: '16px',
    alignItems: 'flex-start',
  },
  alertBannerIcon: {
    fontSize: '28px',
    flexShrink: 0,
  },
  alertBannerContent: {
    flex: 1,
  },
  alertBannerTitle: {
    fontSize: '16px',
    fontWeight: 700,
    color: '#1e293b',
    marginBottom: '4px',
  },
  alertBannerDesc: {
    fontSize: '14px',
    color: '#475569',
    marginBottom: '12px',
  },
  impossibleTravelList: {
    display: 'flex',
    flexDirection: 'column' as const,
    gap: '8px',
  },
  impossibleTravelItem: {
    display: 'flex',
    alignItems: 'center',
    gap: '12px',
    backgroundColor: 'rgba(255,255,255,0.7)',
    padding: '10px 14px',
    borderRadius: '8px',
  },
  impossibleTravelDate: {
    fontSize: '13px',
    fontWeight: 600,
    color: '#1e293b',
    minWidth: '100px',
  },
  impossibleTravelArrow: {
    fontSize: '16px',
    color: '#94a3b8',
  },
  impossibleTravelCountries: {
    display: 'flex',
    gap: '8px',
    flexWrap: 'wrap' as const,
  },
  impossibleTravelCountry: {
    display: 'inline-block',
    backgroundColor: '#e2e8f0',
    color: '#334155',
    padding: '4px 10px',
    borderRadius: '6px',
    fontSize: '12px',
    fontWeight: 600,
  },
  footer: {
    textAlign: 'center' as const,
    paddingTop: '32px',
    borderTop: '1px solid #e2e8f0',
    marginTop: '16px',
  },
  footerText: {
    fontSize: '13px',
    color: '#94a3b8',
  },
};
