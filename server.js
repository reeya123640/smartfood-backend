// server.js - These are the instructions for our SmartFood robot!

// 1. Get the tools from the toolbox
const express = require('express');    // The road-building toolbox
const fetch = require('node-fetch');   // The telephone
const cors = require('cors');          // The special pass
const path = require('path');          // A tool to find files

// 2. Make our robot an 'app' that can do things
//    Our robot will listen on this special number (like a house number)
//    It will try to use a number from the environment first, but if not found, it uses 8081.
const PORT = process.env.PORT || 8081; 
const app = express();

// 3. Tell the robot to use the special pass so it can talk to everyone
app.use(cors());

// 4. Tell the robot where to find our game pictures (HTML, CSS, JS)
//    It will look inside the 'public' folder for them.
app.use(express.static(path.join(__dirname, 'public')));

// 5. Tell the robot how to get food info from the big OpenFoodFacts robot
app.get('/api/product/:barcode', async (req, res) => {
    const barcode = req.params.barcode; // Get the food's ID number

    // Use the telephone to call the OpenFoodFacts robot
    const openFoodFactsUrl = `https://world.openfoodfacts.org/api/v0/product/${barcode}.json`;

    try {
        const response = await fetch(openFoodFactsUrl); // Wait for the call to finish
        
        if (!response.ok) { // If the OpenFoodFacts robot says "no" or has trouble
            console.error(`Trouble calling OpenFoodFacts: ${response.status}`);
            return res.status(response.status).json({ error: 'Could not get food data from big robot' });
        }
        
        const data = await response.json(); // Get the food info back
        res.json(data); // Send the food info to our game screen
    } catch (error) {
        console.error('Oops, something went wrong with the robot call:', error);
        res.status(500).json({ error: 'Robot got confused trying to find food info' });
    }
});

// 6. If someone asks for something else, just show them our main game screen
app.get(/.*/, (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// 7. Tell the robot to start working and tell us its house number
app.listen(PORT, () => {
    console.log(`Our SmartFood robot is awake and listening on: http://localhost:${PORT}`);
});