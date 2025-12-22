import { ConnectButton } from '@rainbow-me/rainbowkit';
import '@rainbow-me/rainbowkit/styles.css';
import React, { useEffect, useState } from "react";
import { getContractReadOnly, getContractWithSigner } from "./components/useContract";
import "./App.css";
import { useAccount } from 'wagmi';
import { useFhevm, useEncrypt, useDecrypt } from '../fhevm-sdk/src';

interface SubscriptionContent {
  id: string;
  title: string;
  creator: string;
  publicValue1: number;
  publicValue2: number;
  description: string;
  timestamp: number;
  isVerified: boolean;
  decryptedValue: number;
  encryptedValueHandle?: string;
}

interface ContentStats {
  totalContent: number;
  verifiedContent: number;
  averageValue: number;
  recentContent: number;
}

const App: React.FC = () => {
  const { address, isConnected } = useAccount();
  const [contents, setContents] = useState<SubscriptionContent[]>([]);
  const [loading, setLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [creatingContent, setCreatingContent] = useState(false);
  const [transactionStatus, setTransactionStatus] = useState<{ visible: boolean; status: "pending" | "success" | "error"; message: string; }>({ 
    visible: false, 
    status: "pending", 
    message: "" 
  });
  const [newContentData, setNewContentData] = useState({ title: "", description: "", value: "" });
  const [selectedContent, setSelectedContent] = useState<SubscriptionContent | null>(null);
  const [decryptedData, setDecryptedData] = useState<number | null>(null);
  const [isDecrypting, setIsDecrypting] = useState(false);
  const [contractAddress, setContractAddress] = useState("");
  const [fhevmInitializing, setFhevmInitializing] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 6;
  const [showStats, setShowStats] = useState(true);

  const { status, initialize, isInitialized } = useFhevm();
  const { encrypt, isEncrypting } = useEncrypt();
  const { verifyDecryption, isDecrypting: fheIsDecrypting } = useDecrypt();

  useEffect(() => {
    const initFhevmAfterConnection = async () => {
      if (!isConnected) return;
      if (isInitialized || fhevmInitializing) return;
      try {
        setFhevmInitializing(true);
        await initialize();
      } catch (error) {
        console.error('Failed to initialize FHEVM:', error);
        setTransactionStatus({ 
          visible: true, 
          status: "error", 
          message: "FHEVM initialization failed" 
        });
        setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      } finally {
        setFhevmInitializing(false);
      }
    };
    initFhevmAfterConnection();
  }, [isConnected, isInitialized, initialize, fhevmInitializing]);

  useEffect(() => {
    const loadDataAndContract = async () => {
      try {
        await loadData();
        if (isConnected) {
          const contract = await getContractReadOnly();
          if (contract) setContractAddress(await contract.getAddress());
        }
      } catch (error) {
        console.error('Failed to load data:', error);
      } finally {
        setLoading(false);
      }
    };
    loadDataAndContract();
  }, [isConnected]);

  const loadData = async () => {
    setIsRefreshing(true);
    try {
      const contract = await getContractReadOnly();
      if (!contract) {
        setContents([]);
        return;
      }
      const businessIds = await contract.getAllBusinessIds();
      const contentsList: SubscriptionContent[] = [];
      for (const businessId of businessIds) {
        try {
          const businessData = await contract.getBusinessData(businessId);
          contentsList.push({
            id: businessId,
            title: businessData.name,
            creator: businessData.creator,
            publicValue1: Number(businessData.publicValue1) || 0,
            publicValue2: Number(businessData.publicValue2) || 0,
            description: businessData.description,
            timestamp: Number(businessData.timestamp),
            isVerified: businessData.isVerified,
            decryptedValue: Number(businessData.decryptedValue) || 0
          });
        } catch (e) {
          console.error('Error loading business data:', e);
        }
      }
      setContents(contentsList);
    } catch (e) {
      console.error('Failed to load data from blockchain:', e);
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Failed to load data" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      setContents([]);
    } finally { 
      setIsRefreshing(false); 
    }
  };

  const handleCreateClick = () => {
    if (!isConnected) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Connect wallet to create" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    if (!isInitialized || fhevmInitializing) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM initializing" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    setShowCreateModal(true);
  };

  const createContent = async () => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Connect wallet" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return; 
    }
    if (!isInitialized) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM not initialized" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    setCreatingContent(true);
    setTransactionStatus({ visible: true, status: "pending", message: "Creating with FHE..." });
    try {
      const contract = await getContractWithSigner();
      if (!contract) throw new Error("No contract");
      const contentValue = parseInt(newContentData.value) || 0;
      const businessId = `content-${Date.now()}`;
      const encryptedResult = await encrypt(contractAddress, address, contentValue);
      const tx = await contract.createBusinessData(
        businessId,
        newContentData.title,
        encryptedResult.encryptedData,
        encryptedResult.proof,
        Math.floor(Math.random() * 100),
        0,
        newContentData.description
      );
      setTransactionStatus({ visible: true, status: "pending", message: "Confirming..." });
      await tx.wait();
      setTransactionStatus({ visible: true, status: "success", message: "Content created!" });
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
      await loadData();
      setShowCreateModal(false);
      setNewContentData({ title: "", description: "", value: "" });
    } catch (e: any) {
      const errorMessage = e.message?.includes("user rejected transaction") 
        ? "Transaction rejected" 
        : "Creation failed";
      setTransactionStatus({ visible: true, status: "error", message: errorMessage });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    } finally { 
      setCreatingContent(false); 
    }
  };

  const handleDecryptClick = async (contentId: string) => {
    if (!isConnected) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Connect wallet to decrypt" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null;
    }
    if (!isInitialized) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM initializing" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null;
    }
    return await decryptData(contentId);
  };

  const decryptData = async (contentId: string): Promise<number | null> => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Connect wallet" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null; 
    }
    setIsDecrypting(true);
    try {
      const contractRead = await getContractReadOnly();
      if (!contractRead) return null;
      const businessData = await contractRead.getBusinessData(contentId);
      if (businessData.isVerified) {
        const storedValue = Number(businessData.decryptedValue) || 0;
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Already verified" 
        });
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
        return storedValue;
      }
      const contractWrite = await getContractWithSigner();
      if (!contractWrite) return null;
      const encryptedValueHandle = await contractRead.getEncryptedValue(contentId);
      const result = await verifyDecryption(
        [encryptedValueHandle],
        contractAddress,
        (abiEncodedClearValues: string, decryptionProof: string) => 
          contractWrite.verifyDecryption(contentId, abiEncodedClearValues, decryptionProof)
      );
      setTransactionStatus({ visible: true, status: "pending", message: "Verifying..." });
      const clearValue = result.decryptionResult.clearValues[encryptedValueHandle];
      await loadData();
      setTransactionStatus({ visible: true, status: "success", message: "Decrypted!" });
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
      return Number(clearValue);
    } catch (e: any) { 
      if (e.message?.includes("Data already verified")) {
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Already verified" 
        });
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
        await loadData();
        return null;
      }
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Decryption failed" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null; 
    } finally { 
      setIsDecrypting(false); 
    }
  };

  const calculateStats = (): ContentStats => {
    const totalContent = contents.length;
    const verifiedContent = contents.filter(c => c.isVerified).length;
    const avgValue = totalContent > 0 
      ? contents.reduce((sum, c) => sum + c.publicValue1, 0) / totalContent 
      : 0;
    const recentContent = contents.filter(c => 
      Date.now()/1000 - c.timestamp < 60 * 60 * 24 * 7
    ).length;
    return { totalContent, verifiedContent, averageValue: avgValue, recentContent };
  };

  const filteredContents = contents.filter(content =>
    content.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
    content.description.toLowerCase().includes(searchQuery.toLowerCase())
  );
  const totalPages = Math.ceil(filteredContents.length / itemsPerPage);
  const paginatedContents = filteredContents.slice(
    (currentPage - 1) * itemsPerPage,
    currentPage * itemsPerPage
  );

  if (loading) return (
    <div className="loading-screen">
      <div className="fhe-spinner"></div>
      <p>Loading encrypted content...</p>
    </div>
  );

  return (
    <div className="app-container">
      <header className="app-header">
        <div className="logo">
          <h1>FheContentPlus</h1>
          <p>Private Content Subscription</p>
        </div>
        <div className="header-actions">
          <ConnectButton accountStatus="address" chainStatus="icon" showBalance={false}/>
        </div>
      </header>

      <div className="main-content">
        <div className="dashboard-column">
          <div className="panel metal-panel">
            <h3>Platform Stats</h3>
            <div className="stats-grid">
              <div className="stat-item">
                <div className="stat-icon">📊</div>
                <div className="stat-value">{calculateStats().totalContent}</div>
                <div className="stat-label">Total Content</div>
              </div>
              <div className="stat-item">
                <div className="stat-icon">✅</div>
                <div className="stat-value">{calculateStats().verifiedContent}</div>
                <div className="stat-label">Verified</div>
              </div>
              <div className="stat-item">
                <div className="stat-icon">📈</div>
                <div className="stat-value">{calculateStats().averageValue.toFixed(1)}</div>
                <div className="stat-label">Avg Score</div>
              </div>
              <div className="stat-item">
                <div className="stat-icon">🆕</div>
                <div className="stat-value">{calculateStats().recentContent}</div>
                <div className="stat-label">This Week</div>
              </div>
            </div>
            <button className="toggle-stats" onClick={() => setShowStats(!showStats)}>
              {showStats ? "Hide" : "Show"} Stats
            </button>
          </div>

          <div className="panel metal-panel">
            <h3>FHE Process</h3>
            <div className="process-flow">
              <div className="flow-step">
                <div className="step-icon">1</div>
                <div className="step-content">
                  <h4>Encrypt</h4>
                  <p>Content data encrypted with FHE</p>
                </div>
              </div>
              <div className="flow-arrow">→</div>
              <div className="flow-step">
                <div className="step-icon">2</div>
                <div className="step-content">
                  <h4>Store</h4>
                  <p>Encrypted data stored on-chain</p>
                </div>
              </div>
              <div className="flow-arrow">→</div>
              <div className="flow-step">
                <div className="step-icon">3</div>
                <div className="step-content">
                  <h4>Decrypt</h4>
                  <p>Offline decryption with relayer-sdk</p>
                </div>
              </div>
              <div className="flow-arrow">→</div>
              <div className="flow-step">
                <div className="step-icon">4</div>
                <div className="step-content">
                  <h4>Verify</h4>
                  <p>On-chain verification via FHE.checkSignatures</p>
                </div>
              </div>
            </div>
          </div>

          <div className="panel metal-panel">
            <h3>Project Info</h3>
            <div className="info-content">
              <p>FHE-based content subscription platform</p>
              <p>Creators set subscription walls</p>
              <p>Users pay to unlock with NFT tickets</p>
              <p>FHE enables private access control</p>
            </div>
          </div>
        </div>

        <div className="content-column">
          <div className="content-header">
            <h2>Encrypted Content</h2>
            <div className="header-controls">
              <div className="search-box">
                <input
                  type="text"
                  placeholder="Search content..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
              </div>
              <button 
                onClick={handleCreateClick} 
                className={`create-btn ${!isConnected || !isInitialized ? 'disabled' : ''}`}
              >
                + New Content
              </button>
              <button 
                onClick={loadData} 
                className="refresh-btn" 
                disabled={isRefreshing}
              >
                {isRefreshing ? "..." : "↻"}
              </button>
            </div>
          </div>

          <div className="content-grid">
            {paginatedContents.length === 0 ? (
              <div className="no-content">
                <p>No encrypted content found</p>
                <button 
                  className="create-btn"
                  onClick={handleCreateClick}
                >
                  Create First Content
                </button>
              </div>
            ) : paginatedContents.map((content) => (
              <div 
                className={`content-card ${content.isVerified ? "verified" : ""}`} 
                key={content.id}
                onClick={() => setSelectedContent(content)}
              >
                <div className="card-header">
                  <div className="card-title">{content.title}</div>
                  <div className="card-badge">{content.isVerified ? "✅ Verified" : "🔐 Locked"}</div>
                </div>
                <div className="card-description">{content.description}</div>
                <div className="card-meta">
                  <span>Creator: {content.creator.substring(0, 6)}...{content.creator.substring(38)}</span>
                  <span>Score: {content.publicValue1}</span>
                </div>
                <div className="card-footer">
                  <div className="card-date">
                    {new Date(content.timestamp * 1000).toLocaleDateString()}
                  </div>
                  <button 
                    className="decrypt-btn"
                    onClick={async (e) => {
                      e.stopPropagation();
                      const result = await handleDecryptClick(content.id);
                      if (result !== null) {
                        setDecryptedData(result);
                      }
                    }}
                    disabled={!isConnected || isDecrypting}
                  >
                    {content.isVerified ? "✅ Verified" : "🔓 Decrypt"}
                  </button>
                </div>
              </div>
            ))}
          </div>

          {totalPages > 1 && (
            <div className="pagination">
              <button 
                onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                disabled={currentPage === 1}
              >
                ←
              </button>
              <span>Page {currentPage} of {totalPages}</span>
              <button 
                onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                disabled={currentPage === totalPages}
              >
                →
              </button>
            </div>
          )}
        </div>
      </div>

      {showCreateModal && (
        <div className="modal-overlay">
          <div className="create-modal">
            <div className="modal-header">
              <h2>Create Encrypted Content</h2>
              <button onClick={() => setShowCreateModal(false)} className="close-modal">×</button>
            </div>
            <div className="modal-body">
              <div className="fhe-notice">
                <strong>FHE 🔐 Encryption</strong>
                <p>Content value encrypted with FHE (Integer only)</p>
              </div>
              <div className="form-group">
                <label>Title *</label>
                <input 
                  type="text" 
                  value={newContentData.title} 
                  onChange={(e) => setNewContentData({...newContentData, title: e.target.value})} 
                  placeholder="Enter title..." 
                />
              </div>
              <div className="form-group">
                <label>Description *</label>
                <input 
                  type="text" 
                  value={newContentData.description} 
                  onChange={(e) => setNewContentData({...newContentData, description: e.target.value})} 
                  placeholder="Enter description..." 
                />
              </div>
              <div className="form-group">
                <label>Encrypted Value (Integer) *</label>
                <input 
                  type="number" 
                  value={newContentData.value} 
                  onChange={(e) => setNewContentData({...newContentData, value: e.target.value})} 
                  placeholder="Enter value..." 
                  step="1"
                  min="0"
                />
                <div className="data-type-label">FHE Encrypted Integer</div>
              </div>
            </div>
            <div className="modal-footer">
              <button onClick={() => setShowCreateModal(false)} className="cancel-btn">Cancel</button>
              <button 
                onClick={createContent} 
                disabled={creatingContent || isEncrypting || !newContentData.title || !newContentData.description || !newContentData.value} 
                className="submit-btn"
              >
                {creatingContent || isEncrypting ? "Encrypting..." : "Create"}
              </button>
            </div>
          </div>
        </div>
      )}

      {selectedContent && (
        <div className="modal-overlay">
          <div className="detail-modal">
            <div className="modal-header">
              <h2>Content Details</h2>
              <button onClick={() => setSelectedContent(null)} className="close-modal">×</button>
            </div>
            <div className="modal-body">
              <div className="detail-info">
                <div className="info-row">
                  <span>Title:</span>
                  <strong>{selectedContent.title}</strong>
                </div>
                <div className="info-row">
                  <span>Creator:</span>
                  <strong>{selectedContent.creator}</strong>
                </div>
                <div className="info-row">
                  <span>Date:</span>
                  <strong>{new Date(selectedContent.timestamp * 1000).toLocaleString()}</strong>
                </div>
                <div className="info-row">
                  <span>Public Score:</span>
                  <strong>{selectedContent.publicValue1}</strong>
                </div>
                <div className="info-row">
                  <span>Description:</span>
                  <p>{selectedContent.description}</p>
                </div>
              </div>
              
              <div className="data-section">
                <h3>Encrypted Content Data</h3>
                <div className="data-row">
                  <div className="data-label">Value:</div>
                  <div className="data-value">
                    {selectedContent.isVerified && selectedContent.decryptedValue ? 
                      `${selectedContent.decryptedValue} (Verified)` : 
                      decryptedData !== null ? 
                      `${decryptedData} (Decrypted)` : 
                      "🔒 FHE Encrypted"
                    }
                  </div>
                  {!isConnected ? (
                    <button className="decrypt-btn disabled">Connect to Decrypt</button>
                  ) : !isInitialized ? (
                    <button className="decrypt-btn disabled">Initializing...</button>
                  ) : (
                    <button 
                      className={`decrypt-btn ${(selectedContent.isVerified || decryptedData !== null) ? 'decrypted' : ''}`}
                      onClick={async () => {
                        const result = await handleDecryptClick(selectedContent.id);
                        if (result !== null) {
                          setDecryptedData(result);
                        }
                      }}
                      disabled={isDecrypting}
                    >
                      {isDecrypting ? "Decrypting..." : 
                       selectedContent.isVerified ? "✅ Verified" : 
                       decryptedData !== null ? "🔄 Re-decrypt" : 
                       "🔓 Decrypt"}
                    </button>
                  )}
                </div>
              </div>
            </div>
            <div className="modal-footer">
              <button onClick={() => setSelectedContent(null)} className="close-btn">Close</button>
            </div>
          </div>
        </div>
      )}

      {transactionStatus.visible && (
        <div className="transaction-modal">
          <div className={`transaction-content ${transactionStatus.status}`}>
            <div className="transaction-icon">
              {transactionStatus.status === "pending" && <div className="fhe-spinner"></div>}
              {transactionStatus.status === "success" && "✓"}
              {transactionStatus.status === "error" && "✗"}
            </div>
            <div className="transaction-message">{transactionStatus.message}</div>
          </div>
        </div>
      )}
    </div>
  );
};

export default App;