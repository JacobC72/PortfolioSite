const DEMO = {
 "model": "claude-haiku-5-5",
 "catalogue": "v1",
 "policy": "policy_v2",
 "invoices": [
  {
   "id": "showroom",
   "customer": "Larkspur Interiors (show home)",
   "number": "INV-1041",
   "date": "12 Jan 2026",
   "lines": [
    {
     "text": "suffolk essential P10 oak prefin clear etched 30\" x 78\"",
     "qty": 2,
     "price": 155.0,
     "expect": [
      "EPFGOSUFP1030"
     ],
     "answer": {
      "decision": "ASSIGN",
      "code": "EPFGOSUFP1030",
      "title": "Suffolk Essential Pattern 10 Pre-Finished Internal Oak Door with Clear Etched Glass",
      "candidates": [],
      "judge_confidence": "high",
      "altered": false,
      "missing_range": false,
      "is_door": true,
      "external": false
     },
     "miss": false,
     "expect_titles": [
      "Suffolk Essential Pattern 10 Pre-Finished Internal Oak Door with Clear Etched Glass"
     ]
    },
    {
     "text": "palermo essential 1 light prefin oak clr glass 762",
     "qty": 2,
     "price": 170.0,
     "expect": [
      "EPFGOPAL1L30"
     ],
     "answer": {
      "decision": "ASSIGN",
      "code": "EPFGOPAL1L30",
      "title": "Palermo Essential 1 Light Pre-Finished Internal Oak Door with Clear Glass",
      "candidates": [],
      "judge_confidence": "high",
      "altered": false,
      "missing_range": false,
      "is_door": true,
      "external": false
     },
     "miss": false,
     "expect_titles": [
      "Palermo Essential 1 Light Pre-Finished Internal Oak Door with Clear Glass"
     ]
    },
    {
     "text": "vancouver ash grey 33 x 78",
     "qty": 4,
     "price": 142.0,
     "expect": [
      "ASHVAN33"
     ],
     "answer": {
      "decision": "ASSIGN",
      "code": "ASHVAN33",
      "title": "Ash Grey Vancouver",
      "candidates": [],
      "judge_confidence": "medium",
      "altered": false,
      "missing_range": false,
      "is_door": true,
      "external": false
     },
     "miss": false,
     "expect_titles": [
      "Ash Grey Vancouver"
     ]
    },
    {
     "text": "ely oak prefin 6 light or 5 light, 27 x 78",
     "qty": 1,
     "price": 185.0,
     "expect": [
      "DEA-ELY-PREFINISHED-OAK-5L-GLASS-686x1981x35",
      "DEA-ELY-PREFINISHED-OAK-6L-GLASS-686x1981x35"
     ],
     "answer": {
      "decision": "REVIEW",
      "code": null,
      "title": null,
      "candidates": [
       {
        "code": "DEA-ELY-HALF-LIGHT-PREFINISHED-OAK-GLASS-686x1981x35",
        "score": 0.01,
        "title": "Deanta Ely Half Light Prefinished Internal Oak Door with Glass"
       },
       {
        "code": "DEA-ELY-PREFINISHED-OAK-5L-GLASS-686x1981x35",
        "score": 0.0095,
        "title": "Deanta Ely Prefinished Oak 5L Glass Internal Door"
       },
       {
        "code": "DEA-ELY-PREFINISHED-OAK-6L-GLASS-686x1981x35",
        "score": 0.009000000000000001,
        "title": "Deanta Ely Prefinished Oak 6L Glass Internal Door"
       }
      ],
      "judge_confidence": "NONE",
      "altered": false,
      "missing_range": false,
      "is_door": true,
      "external": false
     },
     "miss": false,
     "expect_titles": [
      "Deanta Ely Prefinished Oak 5L Glass Internal Door",
      "Deanta Ely Prefinished Oak 6L Glass Internal Door"
     ]
    },
    {
     "text": "brixton black industrial tinted glass 2ft6",
     "qty": 1,
     "price": 236.0,
     "expect": [
      "DEA-BRIXTON-PREFINISHED-BLACK-INDUSTRIAL-TINTED-GLASS-762x1981x35"
     ],
     "answer": {
      "decision": "ASSIGN",
      "code": "DEA-BRIXTON-PREFINISHED-BLACK-INDUSTRIAL-TINTED-GLASS-762x1981x35",
      "title": "Deanta Brixton Prefinished Black Industrial Internal Door with Tinted Glass",
      "candidates": [],
      "judge_confidence": "high",
      "altered": false,
      "missing_range": false,
      "is_door": true,
      "external": false
     },
     "miss": false,
     "expect_titles": [
      "Deanta Brixton Prefinished Black Industrial Internal Door with Tinted Glass"
     ]
    },
    {
     "text": "kensington walnut 762x1981 glazed",
     "qty": 1,
     "price": 214.0,
     "expect": [
      "DEA-KENSINGTON-PREFINISHED-WALNUT-GLASS-762x1981x35"
     ],
     "answer": {
      "decision": "ASSIGN",
      "code": "DEA-KENSINGTON-PREFINISHED-WALNUT-GLASS-762x1981x35",
      "title": "Deanta Kensington Prefinished Internal Walnut Door with Glass",
      "candidates": [],
      "judge_confidence": "high",
      "altered": false,
      "missing_range": false,
      "is_door": true,
      "external": false
     },
     "miss": false,
     "expect_titles": [
      "Deanta Kensington Prefinished Internal Walnut Door with Glass"
     ]
    },
    {
     "text": "montreal ash grey 762 x 1981",
     "qty": 2,
     "price": 151.0,
     "expect": [
      "DEA-MONTREAL-PREFINISHED-DARK-ASH-GREY-762x1981x35",
      "DEA-MONTREAL-PREFINISHED-LIGHT-ASH-GREY-762x1981x35"
     ],
     "answer": {
      "decision": "REVIEW",
      "code": null,
      "title": null,
      "candidates": [
       {
        "code": "DEA-MONTREAL-PREFINISHED-DARK-ASH-GREY-762x1981x35",
        "score": 0.01,
        "title": "Deanta Montreal Prefinished Dark Ash Grey Internal Door"
       },
       {
        "code": "DEA-MONTREAL-PREFINISHED-LIGHT-ASH-GREY-762x1981x35",
        "score": 0.0095,
        "title": "Deanta Montreal Prefinished Light Ash Grey Internal Door"
       },
       {
        "code": "DEA-MONTREAL-PREFINISHED-DARK-ASH-GREY-GLASS-762x1981x35",
        "score": 0.009000000000000001,
        "title": "Deanta Montreal Prefinished Dark Ash Grey Internal Door with Glass"
       }
      ],
      "judge_confidence": "NONE",
      "altered": false,
      "missing_range": false,
      "is_door": true,
      "external": false
     },
     "miss": false,
     "expect_titles": [
      "Deanta Montreal Prefinished Dark Ash Grey Internal Door",
      "Deanta Montreal Prefinished Light Ash Grey Internal Door"
     ]
    },
    {
     "text": "composite front door anthracite 920 x 2100 LH",
     "qty": 1,
     "price": 690.0,
     "expect": [],
     "answer": {
      "decision": "NO_MATCH",
      "code": null,
      "title": null,
      "candidates": [],
      "judge_confidence": "NONE",
      "altered": false,
      "missing_range": false,
      "is_door": true,
      "external": true
     },
     "miss": false,
     "expect_titles": []
    }
   ]
  },
  {
   "id": "refit",
   "customer": "Bramble Row (house refit)",
   "number": "INV-1042",
   "date": "19 Jan 2026",
   "lines": [
    {
     "text": "mexicano oak prefin 1981 x 762",
     "qty": 3,
     "price": 118.0,
     "expect": [
      "PFOMEX30"
     ],
     "answer": {
      "decision": "ASSIGN",
      "code": "PFOMEX30",
      "title": "Oak Mexicano Pre-finished",
      "candidates": [],
      "judge_confidence": "medium",
      "altered": false,
      "missing_range": false,
      "is_door": true,
      "external": false
     },
     "miss": false,
     "expect_titles": [
      "Oak Mexicano Pre-finished"
     ]
    },
    {
     "text": "mexicano oak prefin FD30 30in x 78in for kitchen",
     "qty": 1,
     "price": 164.0,
     "expect": [
      "PFOMEXFC30"
     ],
     "answer": {
      "decision": "ASSIGN",
      "code": "PFOMEXFC30",
      "title": "Oak Mexicano Pre-finished",
      "candidates": [],
      "judge_confidence": "high",
      "altered": false,
      "missing_range": false,
      "is_door": true,
      "external": false
     },
     "miss": false,
     "expect_titles": [
      "Oak Mexicano Pre-finished"
     ]
    },
    {
     "text": "ely oak prefin glzd 27 x 78",
     "qty": 1,
     "price": 172.0,
     "expect": [
      "DEA-ELY-1L-PREFINISHED-FULL-GLASS-OAK-686x1981x35",
      "DEA-ELY-1SL-PREFINISHED-OAK-GLASS-686x1981x35"
     ],
     "answer": {
      "decision": "NO_MATCH",
      "code": null,
      "title": null,
      "candidates": [],
      "judge_confidence": "NONE",
      "altered": false,
      "missing_range": false,
      "is_door": true,
      "external": false
     },
     "miss": true,
     "expect_titles": [
      "Deanta Ely 1L Prefinished Full Glass Internal Oak Door",
      "Deanta Ely 1SL Prefinished Internal Oak Door with Glass"
     ]
    },
    {
     "text": "belize oak unfin glazed 1 lite 2'6 x 6'6",
     "qty": 1,
     "price": 149.0,
     "expect": [
      "OBELG30"
     ],
     "answer": {
      "decision": "ASSIGN",
      "code": "OBELG30",
      "title": "Oak Belize Glazed 1L",
      "candidates": [],
      "judge_confidence": "high",
      "altered": false,
      "missing_range": false,
      "is_door": true,
      "external": false
     },
     "miss": false,
     "expect_titles": [
      "Oak Belize Glazed 1L"
     ]
    },
    {
     "text": "3in ball bearing hinges sat chrome (pr)",
     "qty": 9,
     "price": 6.5,
     "expect": [],
     "answer": {
      "decision": "NO_MATCH",
      "code": null,
      "title": null,
      "candidates": [],
      "judge_confidence": "NONE",
      "altered": false,
      "missing_range": false,
      "is_door": false,
      "external": false
     },
     "miss": false,
     "expect_titles": []
    },
    {
     "text": "mortice latch 3in + lever on rose pack SSS",
     "qty": 6,
     "price": 14.0,
     "expect": [],
     "answer": {
      "decision": "NO_MATCH",
      "code": null,
      "title": null,
      "candidates": [],
      "judge_confidence": "NONE",
      "altered": false,
      "missing_range": false,
      "is_door": false,
      "external": false
     },
     "miss": false,
     "expect_titles": []
    },
    {
     "text": "delivery to site - tail lift needed",
     "qty": 1,
     "price": 45.0,
     "expect": [],
     "answer": {
      "decision": "NO_MATCH",
      "code": null,
      "title": null,
      "candidates": [],
      "judge_confidence": "NONE",
      "altered": false,
      "missing_range": false,
      "is_door": false,
      "external": false
     },
     "miss": false,
     "expect_titles": []
    }
   ]
  },
  {
   "id": "flats",
   "customer": "Copperfield Flats (six units)",
   "number": "INV-1043",
   "date": "2 Feb 2026",
   "lines": [
    {
     "text": "wht primed shaker 4 panel 762 x 1981",
     "qty": 12,
     "price": 96.0,
     "expect": [
      "WFSHAKER4P30"
     ],
     "answer": {
      "decision": "ASSIGN",
      "code": "WFSHAKER4P30",
      "title": "White Shaker 4P",
      "candidates": [],
      "judge_confidence": "medium",
      "altered": false,
      "missing_range": false,
      "is_door": true,
      "external": false
     },
     "miss": false,
     "expect_titles": [
      "White Shaker 4P"
     ]
    },
    {
     "text": "coventry white FD30 838x1981x44 flat entrance",
     "qty": 6,
     "price": 158.0,
     "expect": [
      "DEA-COVENTRY-WHITE-FD30-838x1981x45"
     ],
     "answer": {
      "decision": "ASSIGN",
      "code": "DEA-COVENTRY-WHITE-FD30-838x1981x45",
      "title": "Deanta Coventry White Internal FD30 Fire Door",
      "candidates": [],
      "judge_confidence": "medium",
      "altered": false,
      "missing_range": false,
      "is_door": true,
      "external": false
     },
     "miss": false,
     "expect_titles": [
      "Deanta Coventry White Internal FD30 Fire Door"
     ]
    },
    {
     "text": "mexicano wht primed 762x1981 cut down to 1900",
     "qty": 2,
     "price": 104.0,
     "expect": [
      "WFMEX30"
     ],
     "answer": {
      "decision": "ASSIGN",
      "code": "WFMEX30",
      "title": "White Mexicano",
      "candidates": [],
      "judge_confidence": "high",
      "altered": true,
      "missing_range": false,
      "is_door": true,
      "external": false
     },
     "miss": false,
     "expect_titles": [
      "White Mexicano"
     ]
    },
    {
     "text": "canterbury 4p white 27in, one needs trimming at bottom",
     "qty": 4,
     "price": 99.0,
     "expect": [
      "WFCAN4P27"
     ],
     "answer": {
      "decision": "ASSIGN",
      "code": "WFCAN4P27",
      "title": "White Canterbury 4P",
      "candidates": [],
      "judge_confidence": "medium",
      "altered": false,
      "missing_range": false,
      "is_door": true,
      "external": false
     },
     "miss": false,
     "expect_titles": [
      "White Canterbury 4P"
     ]
    },
    {
     "text": "white door 30in for cupboard, same as last time",
     "qty": 1,
     "price": 80.0,
     "expect": [],
     "answer": {
      "decision": "NO_MATCH",
      "code": null,
      "title": null,
      "candidates": [],
      "judge_confidence": "NONE",
      "altered": false,
      "missing_range": false,
      "is_door": true,
      "external": false
     },
     "miss": false,
     "expect_titles": []
    },
    {
     "text": "oak fire door 33in, customer to confirm style",
     "qty": 2,
     "price": 170.0,
     "expect": [],
     "answer": {
      "decision": "NO_MATCH",
      "code": null,
      "title": null,
      "candidates": [],
      "judge_confidence": "NONE",
      "altered": false,
      "missing_range": false,
      "is_door": true,
      "external": false
     },
     "miss": false,
     "expect_titles": []
    },
    {
     "text": "door lining set softwood 32 x 132 loose stops",
     "qty": 12,
     "price": 24.0,
     "expect": [],
     "answer": {
      "decision": "NO_MATCH",
      "code": null,
      "title": null,
      "candidates": [],
      "judge_confidence": "NONE",
      "altered": false,
      "missing_range": false,
      "is_door": false,
      "external": false
     },
     "miss": false,
     "expect_titles": []
    },
    {
     "text": "fit 24no. doors inc. hardware",
     "qty": 1,
     "price": 1080.0,
     "expect": [],
     "answer": {
      "decision": "NO_MATCH",
      "code": null,
      "title": null,
      "candidates": [],
      "judge_confidence": "NONE",
      "altered": false,
      "missing_range": false,
      "is_door": true,
      "external": false
     },
     "miss": false,
     "expect_titles": []
    }
   ]
  }
 ]
};
