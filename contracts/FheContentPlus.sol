pragma solidity ^0.8.24;

import { FHE, euint32, externalEuint32 } from "@fhevm/solidity/lib/FHE.sol";
import { ZamaEthereumConfig } from "@fhevm/solidity/config/ZamaConfig.sol";

contract FheContentPlus is ZamaEthereumConfig {
    
    struct SubscriptionData {
        string contentId;                    
        euint32 encryptedTicket;        
        uint256 subscriptionPrice;          
        uint256 duration;          
        string contentDescription;            
        address creator;               
        uint256 timestamp;             
        uint32 decryptedTicket; 
        bool isVerified; 
    }
    

    mapping(string => SubscriptionData) public subscriptionData;
    
    string[] public contentIds;
    
    event SubscriptionCreated(string indexed contentId, address indexed creator);
    event TicketVerification(string indexed contentId, uint32 decryptedTicket);
    
    constructor() ZamaEthereumConfig() {
    }
    
    function createSubscription(
        string calldata contentId,
        string calldata contentDescription,
        externalEuint32 encryptedTicket,
        bytes calldata inputProof,
        uint256 subscriptionPrice,
        uint256 duration
    ) external {
        require(bytes(subscriptionData[contentId].contentId).length == 0, "Subscription already exists");
        
        require(FHE.isInitialized(FHE.fromExternal(encryptedTicket, inputProof)), "Invalid encrypted ticket");
        
        subscriptionData[contentId] = SubscriptionData({
            contentId: contentId,
            encryptedTicket: FHE.fromExternal(encryptedTicket, inputProof),
            subscriptionPrice: subscriptionPrice,
            duration: duration,
            contentDescription: contentDescription,
            creator: msg.sender,
            timestamp: block.timestamp,
            decryptedTicket: 0,
            isVerified: false
        });
        
        FHE.allowThis(subscriptionData[contentId].encryptedTicket);
        
        FHE.makePubliclyDecryptable(subscriptionData[contentId].encryptedTicket);
        
        contentIds.push(contentId);
        
        emit SubscriptionCreated(contentId, msg.sender);
    }
    
    function verifyTicket(
        string calldata contentId, 
        bytes memory abiEncodedClearTicket,
        bytes memory decryptionProof
    ) external {
        require(bytes(subscriptionData[contentId].contentId).length > 0, "Subscription does not exist");
        require(!subscriptionData[contentId].isVerified, "Ticket already verified");
        
        bytes32[] memory cts = new bytes32[](1);
        cts[0] = FHE.toBytes32(subscriptionData[contentId].encryptedTicket);
        
        FHE.checkSignatures(cts, abiEncodedClearTicket, decryptionProof);
        
        uint32 decodedTicket = abi.decode(abiEncodedClearTicket, (uint32));
        
        subscriptionData[contentId].decryptedTicket = decodedTicket;
        subscriptionData[contentId].isVerified = true;
        
        emit TicketVerification(contentId, decodedTicket);
    }
    
    function getEncryptedTicket(string calldata contentId) external view returns (euint32) {
        require(bytes(subscriptionData[contentId].contentId).length > 0, "Subscription does not exist");
        return subscriptionData[contentId].encryptedTicket;
    }
    
    function getSubscriptionData(string calldata contentId) external view returns (
        string memory contentDescription,
        uint256 subscriptionPrice,
        uint256 duration,
        address creator,
        uint256 timestamp,
        bool isVerified,
        uint32 decryptedTicket
    ) {
        require(bytes(subscriptionData[contentId].contentId).length > 0, "Subscription does not exist");
        SubscriptionData storage data = subscriptionData[contentId];
        
        return (
            data.contentDescription,
            data.subscriptionPrice,
            data.duration,
            data.creator,
            data.timestamp,
            data.isVerified,
            data.decryptedTicket
        );
    }
    
    function getAllContentIds() external view returns (string[] memory) {
        return contentIds;
    }
    
    function isAvailable() public pure returns (bool) {
        return true;
    }
}