// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import { FHE, euint32, ebool } from "@fhevm/solidity/lib/FHE.sol";
import { SepoliaConfig } from "@fhevm/solidity/config/ZamaConfig.sol";

contract EncryptedBettingOdds is SepoliaConfig {
    struct EncryptedBet {
        uint256 id;
        euint32 encryptedUserId;       // Encrypted user identifier
        euint32 encryptedBetAmount;    // Encrypted bet amount
        euint32 encryptedMatchId;      // Encrypted match identifier
        euint32 encryptedOutcome;      // Encrypted predicted outcome
        uint256 timestamp;
    }
    
    struct DecryptedBet {
        string userId;
        string betAmount;
        string matchId;
        string outcome;
        bool isRevealed;
    }
    
    struct EncryptedOdds {
        euint32 oddsHome;
        euint32 oddsDraw;
        euint32 oddsAway;
        bool initialized;
    }

    uint256 public betCount;
    mapping(uint256 => EncryptedBet) public encryptedBets;
    mapping(uint256 => DecryptedBet) public decryptedBets;
    mapping(uint256 => EncryptedOdds) public matchOdds;
    mapping(uint256 => uint256) private requestToBetId;

    event BetSubmitted(uint256 indexed id, uint256 timestamp);
    event DecryptionRequested(uint256 indexed id);
    event BetDecrypted(uint256 indexed id);
    event OddsUpdated(uint256 indexed matchId);

    modifier onlyBetOwner(uint256 betId) {
        _;
    }

    /// @notice Submit encrypted bet
    function submitEncryptedBet(
        euint32 encryptedUserId,
        euint32 encryptedBetAmount,
        euint32 encryptedMatchId,
        euint32 encryptedOutcome
    ) public {
        betCount += 1;
        uint256 newId = betCount;

        encryptedBets[newId] = EncryptedBet({
            id: newId,
            encryptedUserId: encryptedUserId,
            encryptedBetAmount: encryptedBetAmount,
            encryptedMatchId: encryptedMatchId,
            encryptedOutcome: encryptedOutcome,
            timestamp: block.timestamp
        });

        decryptedBets[newId] = DecryptedBet({
            userId: "",
            betAmount: "",
            matchId: "",
            outcome: "",
            isRevealed: false
        });

        emit BetSubmitted(newId, block.timestamp);
    }

    /// @notice Request bet decryption
    function requestBetDecryption(uint256 betId) public onlyBetOwner(betId) {
        EncryptedBet storage bet = encryptedBets[betId];
        require(!decryptedBets[betId].isRevealed, "Already decrypted");

        bytes32 ;
        ciphertexts[0] = FHE.toBytes32(bet.encryptedUserId);
        ciphertexts[1] = FHE.toBytes32(bet.encryptedBetAmount);
        ciphertexts[2] = FHE.toBytes32(bet.encryptedMatchId);
        ciphertexts[3] = FHE.toBytes32(bet.encryptedOutcome);

        uint256 reqId = FHE.requestDecryption(ciphertexts, this.decryptBet.selector);
        requestToBetId[reqId] = betId;

        emit DecryptionRequested(betId);
    }

    /// @notice Callback for decrypted bet
    function decryptBet(uint256 requestId, bytes memory cleartexts, bytes memory proof) public {
        uint256 betId = requestToBetId[requestId];
        require(betId != 0, "Invalid request");

        EncryptedBet storage eBet = encryptedBets[betId];
        DecryptedBet storage dBet = decryptedBets[betId];
        require(!dBet.isRevealed, "Already decrypted");

        FHE.checkSignatures(requestId, cleartexts, proof);

        string[] memory results = abi.decode(cleartexts, (string[]));

        dBet.userId = results[0];
        dBet.betAmount = results[1];
        dBet.matchId = results[2];
        dBet.outcome = results[3];
        dBet.isRevealed = true;

        updateOdds(abi.decode(results[2], (uint256)), results[3]);

        emit BetDecrypted(betId);
    }

    /// @notice Update odds based on decrypted bet
    function updateOdds(uint256 matchId, string memory outcome) internal {
        EncryptedOdds storage odds = matchOdds[matchId];

        if (!odds.initialized) {
            odds.oddsHome = FHE.asEuint32(100);
            odds.oddsDraw = FHE.asEuint32(100);
            odds.oddsAway = FHE.asEuint32(100);
            odds.initialized = true;
        }

        if (compareStrings(outcome, "home")) {
            odds.oddsHome = FHE.add(odds.oddsHome, FHE.asEuint32(1));
        } else if (compareStrings(outcome, "draw")) {
            odds.oddsDraw = FHE.add(odds.oddsDraw, FHE.asEuint32(1));
        } else if (compareStrings(outcome, "away")) {
            odds.oddsAway = FHE.add(odds.oddsAway, FHE.asEuint32(1));
        }

        emit OddsUpdated(matchId);
    }

    /// @notice Get decrypted bet details
    function getDecryptedBet(uint256 betId) public view returns (
        string memory userId,
        string memory betAmount,
        string memory matchId,
        string memory outcome,
        bool isRevealed
    ) {
        DecryptedBet storage b = decryptedBets[betId];
        return (b.userId, b.betAmount, b.matchId, b.outcome, b.isRevealed);
    }

    /// @notice Get encrypted odds
    function getEncryptedOdds(uint256 matchId) public view returns (EncryptedOdds memory) {
        return matchOdds[matchId];
    }

    // Helper function for string comparison
    function compareStrings(string memory a, string memory b) internal pure returns (bool) {
        return keccak256(abi.encodePacked(a)) == keccak256(abi.encodePacked(b));
    }
}
