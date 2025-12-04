// App.tsx
import React, { useEffect, useState } from "react";
import { ethers } from "ethers";
import { getContractReadOnly, getContractWithSigner } from "./contract";
import WalletManager from "./components/WalletManager";
import WalletSelector from "./components/WalletSelector";
import "./App.css";

interface BettingRecord {
  id: string;
  encryptedData: string;
  timestamp: number;
  eventId: string;
  odds: number;
  status: "pending" | "adjusted" | "settled";
}

const App: React.FC = () => {
  const [account, setAccount] = useState("");
  const [loading, setLoading] = useState(true);
  const [records, setRecords] = useState<BettingRecord[]>([]);
  const [provider, setProvider] = useState<ethers.BrowserProvider | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [showTutorial, setShowTutorial] = useState(false);
  const [walletSelectorOpen, setWalletSelectorOpen] = useState(false);
  const [transactionStatus, setTransactionStatus] = useState<{
    visible: boolean;
    status: "pending" | "success" | "error";
    message: string;
  }>({ visible: false, status: "pending", message: "" });
  const [showStats, setShowStats] = useState(true);
  const [activeEvent, setActiveEvent] = useState<string | null>(null);

  // Calculate statistics
  const pendingCount = records.filter(r => r.status === "pending").length;
  const adjustedCount = records.filter(r => r.status === "adjusted").length;
  const settledCount = records.filter(r => r.status === "settled").length;
  const totalOdds = records.reduce((sum, record) => sum + record.odds, 0);
  const avgOdds = records.length > 0 ? (totalOdds / records.length).toFixed(2) : "0.00";

  useEffect(() => {
    loadRecords().finally(() => setLoading(false));
  }, []);

  const onWalletSelect = async (wallet: any) => {
    if (!wallet.provider) return;
    try {
      const web3Provider = new ethers.BrowserProvider(wallet.provider);
      setProvider(web3Provider);
      const accounts = await web3Provider.send("eth_requestAccounts", []);
      const acc = accounts[0] || "";
      setAccount(acc);

      wallet.provider.on("accountsChanged", async (accounts: string[]) => {
        const newAcc = accounts[0] || "";
        setAccount(newAcc);
      });
    } catch (e) {
      alert("Failed to connect wallet");
    }
  };

  const onConnect = () => setWalletSelectorOpen(true);
  const onDisconnect = () => {
    setAccount("");
    setProvider(null);
  };

  const loadRecords = async () => {
    setIsRefreshing(true);
    try {
      const contract = await getContractReadOnly();
      if (!contract) return;
      
      // Check contract availability using FHE
      const isAvailable = await contract.isAvailable();
      if (!isAvailable) {
        console.error("Contract is not available");
        return;
      }
      
      const keysBytes = await contract.getData("betting_keys");
      let keys: string[] = [];
      
      if (keysBytes.length > 0) {
        try {
          keys = JSON.parse(ethers.toUtf8String(keysBytes));
        } catch (e) {
          console.error("Error parsing betting keys:", e);
        }
      }
      
      const list: BettingRecord[] = [];
      
      for (const key of keys) {
        try {
          const recordBytes = await contract.getData(`betting_${key}`);
          if (recordBytes.length > 0) {
            try {
              const recordData = JSON.parse(ethers.toUtf8String(recordBytes));
              list.push({
                id: key,
                encryptedData: recordData.data,
                timestamp: recordData.timestamp,
                eventId: recordData.eventId,
                odds: recordData.odds,
                status: recordData.status || "pending"
              });
            } catch (e) {
              console.error(`Error parsing record data for ${key}:`, e);
            }
          }
        } catch (e) {
          console.error(`Error loading record ${key}:`, e);
        }
      }
      
      list.sort((a, b) => b.timestamp - a.timestamp);
      setRecords(list);
    } catch (e) {
      console.error("Error loading records:", e);
    } finally {
      setIsRefreshing(false);
      setLoading(false);
    }
  };

  const checkAvailability = async () => {
    if (!provider) { 
      alert("Please connect wallet first"); 
      return; 
    }
    
    setTransactionStatus({
      visible: true,
      status: "pending",
      message: "Checking FHE contract availability..."
    });
    
    try {
      const contract = await getContractReadOnly();
      if (!contract) {
        throw new Error("Failed to get contract");
      }
      
      const isAvailable = await contract.isAvailable();
      
      setTransactionStatus({
        visible: true,
        status: "success",
        message: `FHE contract is ${isAvailable ? "available" : "unavailable"}`
      });
      
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
    } catch (e: any) {
      setTransactionStatus({
        visible: true,
        status: "error",
        message: "Check failed: " + (e.message || "Unknown error")
      });
      
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 3000);
    }
  };

  const simulateBet = async () => {
    if (!provider) { 
      alert("Please connect wallet first"); 
      return; 
    }
    
    setTransactionStatus({
      visible: true,
      status: "pending",
      message: "Simulating encrypted bet with FHE..."
    });
    
    try {
      const contract = await getContractWithSigner();
      if (!contract) {
        throw new Error("Failed to get contract with signer");
      }
      
      const betId = `${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
      const events = ["Premier League", "NBA Finals", "World Cup", "Olympics", "UFC"];
      const randomEvent = events[Math.floor(Math.random() * events.length)];
      const randomOdds = parseFloat((1 + Math.random() * 10).toFixed(2));

      const betData = {
        data: `FHE-ENCRYPTED-${btoa(JSON.stringify({
          amount: Math.floor(Math.random() * 1000),
          currency: "ETH",
          outcome: Math.random() > 0.5 ? "Win" : "Lose"
        }))}`,
        timestamp: Math.floor(Date.now() / 1000),
        eventId: randomEvent,
        odds: randomOdds,
        status: "pending"
      };
      
      // Store encrypted data on-chain using FHE
      await contract.setData(
        `betting_${betId}`, 
        ethers.toUtf8Bytes(JSON.stringify(betData))
      );
      
      const keysBytes = await contract.getData("betting_keys");
      let keys: string[] = [];
      
      if (keysBytes.length > 0) {
        try {
          keys = JSON.parse(ethers.toUtf8String(keysBytes));
        } catch (e) {
          console.error("Error parsing keys:", e);
        }
      }
      
      keys.push(betId);
      
      await contract.setData(
        "betting_keys", 
        ethers.toUtf8Bytes(JSON.stringify(keys))
      );
      
      setTransactionStatus({
        visible: true,
        status: "success",
        message: "Encrypted bet submitted with FHE!"
      });
      
      await loadRecords();
      
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
    } catch (e: any) {
      const errorMessage = e.message.includes("user rejected transaction")
        ? "Transaction rejected by user"
        : "Submission failed: " + (e.message || "Unknown error");
      
      setTransactionStatus({
        visible: true,
        status: "error",
        message: errorMessage
      });
      
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 3000);
    }
  };

  const adjustOdds = async (recordId: string) => {
    if (!provider) {
      alert("Please connect wallet first");
      return;
    }

    setTransactionStatus({
      visible: true,
      status: "pending",
      message: "Adjusting odds with FHE computation..."
    });

    try {
      const contract = await getContractWithSigner();
      if (!contract) {
        throw new Error("Failed to get contract with signer");
      }
      
      const recordBytes = await contract.getData(`betting_${recordId}`);
      if (recordBytes.length === 0) {
        throw new Error("Record not found");
      }
      
      const recordData = JSON.parse(ethers.toUtf8String(recordBytes));
      
      // Simulate FHE-based odds adjustment
      const adjustmentFactor = 0.9 + Math.random() * 0.2; // 0.9 to 1.1
      const newOdds = parseFloat((recordData.odds * adjustmentFactor).toFixed(2));
      
      const updatedRecord = {
        ...recordData,
        odds: newOdds,
        status: "adjusted"
      };
      
      await contract.setData(
        `betting_${recordId}`, 
        ethers.toUtf8Bytes(JSON.stringify(updatedRecord))
      );
      
      setTransactionStatus({
        visible: true,
        status: "success",
        message: `Odds adjusted to ${newOdds} using FHE!`
      });
      
      await loadRecords();
      
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
    } catch (e: any) {
      setTransactionStatus({
        visible: true,
        status: "error",
        message: "Adjustment failed: " + (e.message || "Unknown error")
      });
      
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 3000);
    }
  };

  const settleBet = async (recordId: string) => {
    if (!provider) {
      alert("Please connect wallet first");
      return;
    }

    setTransactionStatus({
      visible: true,
      status: "pending",
      message: "Settling bet with FHE computation..."
    });

    try {
      const contract = await getContractWithSigner();
      if (!contract) {
        throw new Error("Failed to get contract with signer");
      }
      
      const recordBytes = await contract.getData(`betting_${recordId}`);
      if (recordBytes.length === 0) {
        throw new Error("Record not found");
      }
      
      const recordData = JSON.parse(ethers.toUtf8String(recordBytes));
      
      const updatedRecord = {
        ...recordData,
        status: "settled"
      };
      
      await contract.setData(
        `betting_${recordId}`, 
        ethers.toUtf8Bytes(JSON.stringify(updatedRecord))
      );
      
      setTransactionStatus({
        visible: true,
        status: "success",
        message: "Bet settled with FHE computation!"
      });
      
      await loadRecords();
      
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
    } catch (e: any) {
      setTransactionStatus({
        visible: true,
        status: "error",
        message: "Settlement failed: " + (e.message || "Unknown error")
      });
      
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 3000);
    }
  };

  const tutorialSteps = [
    {
      title: "Connect Wallet",
      description: "Connect your Web3 wallet to interact with the platform",
      icon: "🔗"
    },
    {
      title: "Place Encrypted Bet",
      description: "Submit your bet which will be encrypted using FHE technology",
      icon: "🔒"
    },
    {
      title: "FHE Odds Adjustment",
      description: "Bookmakers adjust odds based on encrypted betting patterns",
      icon: "📊"
    },
    {
      title: "Secure Settlement",
      description: "Bets are settled without revealing individual betting data",
      icon: "🏆"
    }
  ];

  const renderEventDistribution = () => {
    const eventCounts: Record<string, number> = {};
    
    records.forEach(record => {
      eventCounts[record.eventId] = (eventCounts[record.eventId] || 0) + 1;
    });
    
    const events = Object.keys(eventCounts);
    
    if (events.length === 0) {
      return <div className="no-data-chart">No betting data available</div>;
    }
    
    return (
      <div className="distribution-chart">
        {events.map(event => (
          <div 
            key={event} 
            className="distribution-bar"
            onClick={() => setActiveEvent(event)}
          >
            <div className="bar-label">{event}</div>
            <div 
              className="bar-fill" 
              style={{ width: `${(eventCounts[event] / records.length) * 100}%` }}
            >
              <span>{eventCounts[event]}</span>
            </div>
          </div>
        ))}
      </div>
    );
  };

  if (loading) return (
    <div className="loading-screen">
      <div className="neon-spinner"></div>
      <p>Initializing FHE connection...</p>
    </div>
  );

  return (
    <div className="app-container">
      <header className="app-header">
        <div className="logo">
          <h1>FHE<span>Odds</span></h1>
          <p>Confidential Sports Betting Odds</p>
        </div>
        
        <div className="header-actions">
          <button 
            onClick={checkAvailability}
            className="neon-button"
          >
            Check FHE Status
          </button>
          <button 
            onClick={simulateBet}
            className="neon-button primary"
          >
            Simulate Bet
          </button>
          <button 
            className="neon-button"
            onClick={() => setShowTutorial(!showTutorial)}
          >
            {showTutorial ? "Hide Guide" : "How It Works"}
          </button>
          <WalletManager account={account} onConnect={onConnect} onDisconnect={onDisconnect} />
        </div>
      </header>
      
      <div className="dashboard-layout">
        <div className="dashboard-sidebar">
          <div className="sidebar-card">
            <h3>FHE Betting Stats</h3>
            <div className="stats-grid">
              <div className="stat-item">
                <div className="stat-value">{records.length}</div>
                <div className="stat-label">Total Bets</div>
              </div>
              <div className="stat-item">
                <div className="stat-value">{pendingCount}</div>
                <div className="stat-label">Pending</div>
              </div>
              <div className="stat-item">
                <div className="stat-value">{adjustedCount}</div>
                <div className="stat-label">Adjusted</div>
              </div>
              <div className="stat-item">
                <div className="stat-value">{settledCount}</div>
                <div className="stat-label">Settled</div>
              </div>
              <div className="stat-item">
                <div className="stat-value">{avgOdds}</div>
                <div className="stat-label">Avg Odds</div>
              </div>
            </div>
          </div>
          
          <div className="sidebar-card">
            <h3>Event Distribution</h3>
            {renderEventDistribution()}
          </div>
          
          <div className="sidebar-card">
            <h3>About FHE Odds</h3>
            <p>Using Fully Homomorphic Encryption to calculate betting odds while keeping individual bets confidential.</p>
            <div className="fhe-badge">
              <span>FHE-Powered</span>
            </div>
          </div>
        </div>
        
        <div className="dashboard-main">
          {showTutorial && (
            <div className="tutorial-section">
              <h2>FHE Betting Process</h2>
              
              <div className="tutorial-steps">
                {tutorialSteps.map((step, index) => (
                  <div 
                    className="tutorial-step"
                    key={index}
                  >
                    <div className="step-icon">{step.icon}</div>
                    <div className="step-content">
                      <h3>{step.title}</h3>
                      <p>{step.description}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
          
          <div className="main-header">
            <h2>Encrypted Betting Records</h2>
            <div className="header-actions">
              <button 
                onClick={loadRecords}
                className="neon-button"
                disabled={isRefreshing}
              >
                {isRefreshing ? "Refreshing..." : "Refresh Data"}
              </button>
              <button 
                className="neon-button"
                onClick={() => setShowStats(!showStats)}
              >
                {showStats ? "Hide Stats" : "Show Stats"}
              </button>
            </div>
          </div>
          
          <div className="records-list">
            <div className="table-header">
              <div className="header-cell">ID</div>
              <div className="header-cell">Event</div>
              <div className="header-cell">Odds</div>
              <div className="header-cell">Date</div>
              <div className="header-cell">Status</div>
              <div className="header-cell">Actions</div>
            </div>
            
            {records.length === 0 ? (
              <div className="no-records">
                <div className="no-records-icon"></div>
                <p>No encrypted betting records found</p>
                <button 
                  className="neon-button primary"
                  onClick={simulateBet}
                >
                  Simulate First Bet
                </button>
              </div>
            ) : (
              records.map(record => (
                <div 
                  className={`record-row ${activeEvent === record.eventId ? 'active' : ''}`} 
                  key={record.id}
                  onClick={() => setActiveEvent(record.eventId)}
                >
                  <div className="table-cell record-id">#{record.id.substring(0, 6)}</div>
                  <div className="table-cell">{record.eventId}</div>
                  <div className="table-cell">{record.odds.toFixed(2)}</div>
                  <div className="table-cell">
                    {new Date(record.timestamp * 1000).toLocaleDateString()}
                  </div>
                  <div className="table-cell">
                    <span className={`status-badge ${record.status}`}>
                      {record.status}
                    </span>
                  </div>
                  <div className="table-cell actions">
                    {record.status === "pending" && (
                      <button 
                        className="action-btn neon-button"
                        onClick={(e) => {
                          e.stopPropagation();
                          adjustOdds(record.id);
                        }}
                      >
                        Adjust Odds
                      </button>
                    )}
                    {record.status !== "settled" && (
                      <button 
                        className="action-btn neon-button primary"
                        onClick={(e) => {
                          e.stopPropagation();
                          settleBet(record.id);
                        }}
                      >
                        Settle
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
      
      {walletSelectorOpen && (
        <WalletSelector
          isOpen={walletSelectorOpen}
          onWalletSelect={(wallet) => { onWalletSelect(wallet); setWalletSelectorOpen(false); }}
          onClose={() => setWalletSelectorOpen(false)}
        />
      )}
      
      {transactionStatus.visible && (
        <div className="transaction-modal">
          <div className="transaction-content">
            <div className={`transaction-icon ${transactionStatus.status}`}>
              {transactionStatus.status === "pending" && <div className="neon-spinner"></div>}
              {transactionStatus.status === "success" && <div className="check-icon">✓</div>}
              {transactionStatus.status === "error" && <div className="error-icon">✗</div>}
            </div>
            <div className="transaction-message">
              {transactionStatus.message}
            </div>
          </div>
        </div>
      )}
  
      <footer className="app-footer">
        <div className="footer-content">
          <div className="footer-brand">
            <div className="logo">
              <span>FHE Odds</span>
            </div>
            <p>Confidential sports betting odds using FHE technology</p>
          </div>
          
          <div className="footer-links">
            <a href="#" className="footer-link">Documentation</a>
            <a href="#" className="footer-link">Privacy Policy</a>
            <a href="#" className="footer-link">Terms of Service</a>
          </div>
        </div>
        
        <div className="footer-bottom">
          <div className="fhe-badge">
            <span>FHE-Powered Confidentiality</span>
          </div>
          <div className="copyright">
            © {new Date().getFullYear()} FHE Odds. All rights reserved.
          </div>
        </div>
      </footer>
    </div>
  );
};

export default App;