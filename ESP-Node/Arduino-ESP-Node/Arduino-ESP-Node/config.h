//
//  config.h
//  Raedam
//
//  Created on 1/10/2019. Modified on 8/21/2020.
//  Copyright © 2020 Raedam Inc. All rights reserved.
//

#ifndef CONFIG_H
#define CONFIG_H

#define MESH_SSID     "REDACTED"
#define MESH_PASSWORD "REDACTED"
#define MESH_PORT     5555

#define UNIQUE_ID 13          //this node
#define NEXT_NODE_ID "14"     //node to forward previous node + this node's info to

#define PIN_ECHO 27
#define PIN_TRIG 12

#define DEBUGGING

#define COLLECT_TIME 300       //seconds

#endif
