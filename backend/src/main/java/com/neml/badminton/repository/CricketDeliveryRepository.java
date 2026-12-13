package com.neml.badminton.repository;
import com.neml.badminton.entity.CricketDelivery; import org.springframework.data.jpa.repository.JpaRepository; import java.util.*;
public interface CricketDeliveryRepository extends JpaRepository<CricketDelivery,UUID>{
 Optional<CricketDelivery> findByChampionshipIdAndIdempotencyKey(UUID cid,String key);
 Optional<CricketDelivery> findByIdAndChampionshipId(UUID id,UUID cid);
 Optional<CricketDelivery> findTopByInningsIdOrderByDeliverySequenceDesc(UUID inningsId);
 Optional<CricketDelivery> findTopByChampionshipIdAndInningsIdAndVoidedFalseOrderByDeliverySequenceDesc(UUID cid,UUID inningsId);
 List<CricketDelivery> findAllByChampionshipIdAndInningsIdAndVoidedFalseOrderByDeliverySequence(UUID cid,UUID inningsId);
 @org.springframework.data.jpa.repository.Query("""
     select d from CricketDelivery d join fetch d.innings i join i.match m
     where d.championship.id = :cid and m.status = com.neml.badminton.entity.MatchStatus.COMPLETED and d.voided = false
     order by m.matchNumber, i.inningsNumber, d.deliverySequence
     """)
 List<CricketDelivery> finalizedLedger(@org.springframework.data.repository.query.Param("cid") UUID cid);
 long countByChampionshipIdAndInningsIdAndBowlerPlayerIdAndLegalBallTrueAndVoidedFalse(UUID cid,UUID inningsId,UUID bowlerPlayerId);
}
